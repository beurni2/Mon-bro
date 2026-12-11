# Inventory

Every screen family of the UI/UX specification (ux §24 to §27) and each of its states, with its render, its final frame, its status and its stage. Statuses and naming: `docs/DESIGN-HANDOFF.md`, "The inventory" and "Naming rule". Keep it current in the same commit as the change, and never delete a row (ADR-021).

**Counts:** `python3 tools/ci/inventory_counts.py` prints the families and states by lane and by status, from the rows below. Nobody writes them here, so the app and web lanes never edit the same line (ADR-037). The paragraph that held them until 9 December 2026, with how each handoff entered, is kept in `docs/JOURNAL.md` section 2.7.

Every async screen also has spec §22's states, snapshotted for each family even where its row doesn't list them: loading, first-use empty, filtered empty, offline with the last refresh, retryable failure, permission denied, and unavailable or deleted. Every state is snapshotted at 390 points, 320 points and 200% text (T51).

## Known differences

Where a render breaks a rule, the build follows the rule until the founder decides (ADR-017). Handoff 0 redraws the key screens with these corrected (`docs/design/handoff-0/brief.md`). The stand-ins in every render (the fallback font, the real fan photograph, the example network and data) are in `README.md`.

| Id | Where | What the render does | The rule | What the build does |
|---|---|---|---|---|
| KD1 | B04 / Entrée, B15 / Plans d'offre, W01 / Campagne | The Plan d'offre cards and page omit the accepted maximum and the upfront amount | ux §03 (opportunity card), spec §5 (presentation), spec §23 (B15–B18) | Show both, beside the provisional price (T28) |
| KD2 | B04 / Entrée, B15 / Plans d'offre, the offering share template | "24/30 acomptes confirmés" where B16 and ux §11 say "paiements confirmés" for the same deposit campaign | ux §10, §11; spec §3 | FQ7's default: "paiements confirmés" |
| KD3 | B04 / Suite, M08 / Confirmer mes prix | "Riz parfumé · 25 kg" without its brand, where B11 names "Marque du Marché · sac de 25 kg" | spec §6 (catalog keys), ux §08 | Every price names its exact variant (T2, T28) |
| KD4 | B09 / Comparer | The offers show model, price, branch, condition and warranty, but not charges, availability or expiry | ux §06 (B09) | Show all of ux §06's list |
| KD5 | B09 / Comparer | The tab bar marks Accueil; B09 is reached from Recherches (B08) | ux §01, §24 | Recherches is the active tab |
| KD6 | B11 / Plusieurs prix | The rows omit availability, and "Confirmé à 08:40" has no day | ux §08, §23 | Availability on each row; "Aujourd'hui à 08:40" (T48) |
| KD7 | B33 / Détail | A buyer plan's desired price sits in a sunshine panel; the tokens give Plans d'achat pale coral, as the buying share template does | brand p3; ux §02 (token picture) | Pale coral (T49; FQ9) |
| KD8 | B11 / Plusieurs prix, B34 / Hors de tes zones, B21 / Prix final / Remboursement en cours, S10 / Remboursement / Bureau | Sunshine used for a price range, a notice, a refund and a status badge | brand p3; ux §02 | FQ9's default: sunshine only for Plans d'offre and provisional prices; handoff 0 proposes the rest |
| KD9 | B34 / Propositions | Each proposal omits its own product and condition, and dates read "5 déc." | ux §09 (B34), §23 | Product and condition per proposal; "5 décembre à 18 h" |
| KD10 | B35 / Mes plans | The selected chip is marked by colour alone | ux §03 (selection), spec §22 | Label, border and check (T49) |
| KD11 | M04 / Tableau de bord | The commercial actions come before the pickups and exceptions, and Espace Pro's tab bar is missing | ux §16, §01; spec §18 | Pickups, exceptions and unanswered requests first; the tab bar |
| KD12 | S10 / Remboursement / Bureau | The rail differs from ux §01's Studio destinations, and the existing instruction carries the case's own reference, RF-1028 | ux §01, §20 | FQ8's default rail; a distinct instruction reference |
| KD13 | The two share templates | Their live text names Open Sans, while the brand's interface face is Source Sans 3 | brand p3 | The share images are set in Source Sans 3 unless the founder says otherwise |
| KD14 | The tokens | No 12/16 size for the compact tab label that ux §02 allows | ux §02; brand/tokens/mon_bro.json | Handoff 0's component sheet settles the tab bar's type |
| KD15 | B04 / Entrée, B04 / Suite, B15 / Plans d'offre, B15 / Plans d'achat, B17 / Acompte / Consentement accepté, B21 / Prix final / Remboursement en cours, B32 / Publier, B34 / Propositions, M04 / Tableau de bord, M23 / Répondre, M23 / Demande par zone, and the cover picture | The product names in lower case mid-sentence: "Les plans d’offre", "Les plans d’achat", "Créer un plan d’achat", "Publier le plan d’achat", "ce plan d’offre", "Résultat du plan d’offre", "Voir le plan d’offre", "Créer un plan d’offre", "Confirmer mes prix du jour" | T47; FQ27, answered by the founder on 7 December 2026 (ADR-030) | "Plan d’achat", "Plan d’offre" and "Prix du Jour" always capitalised; the copy lint fails the lower-case forms |
| KD16 | B06 / Étape 1 | The budget's label reads "Budget total pour 1 article" | spec §4 ("The proposed label for the ceiling is “Budget total pour cette quantité”") | "Budget total pour cette quantité", the amount a total for the quantity; handoff 3's brief asks for it |
| KD17 | B06 / Étape 1 | The product is typed as free text ("Produit"), its requirements in one free field ("Précisions"), and the privacy line reads "Ce budget reste privé." (ux §06 explains "Ce budget reste privé") | T64; ai §5.2, §7.1, §7.3; ADR-043; `docs/plans/ai-catalog-r1.md` section 6.2 | The product chosen from the catalog with its labelled photo, the category's attributes each required or preferred ("Je ne sais pas" for a preference), the buyer's description kept (FQ66), and "Ton budget reste privé."; handoff 3's brief asks for it |

## Retired ids

B13, B14, M10 and W02 appear in neither spec: the indexes map the 72 active families and skip these ids (ux §24 to §27; spec §23, §24). They are never built and never reused (T62). Standalone Déstockage, Bons plans du jour and La Force du Nombre are outside V1 (spec §1).

## States

### B01 · Welcome (Bienvenue)

ux §24 · app lane · Stage 0. The spec's variants: New guest, returning guest, preserved link.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B01 / Nouvel invité | `B01-nouvel-invite` | New guest | | `screens/B01-nouvel-invite.png`, F01 of handoff 1 | built | Built by `app/st0-shell` (slice 9): `apps/mobile/src/screens/Welcome.tsx`, Lab state `B01-nouvel-invite`, and `B01-nouvel-invite-bas` for the screen's foot; the frame's "Retour Android" line is the handoff's annotation, not shipped; F01 to F03 space every line of the cards 20 points apart (the frames' `.welcome>div` rule reaches the cards), and the build keeps handoff 1's card: 8 points within each way's name and line, 16 between ways |
| B01 / Invité de retour | `B01-invite-de-retour` | Returning guest | | `screens/B01-invite-de-retour.png`, F01 of handoff 2 (handoff 1's F02 stays in `claude-design/handoff-1/`) | built | Built by `app/st0-shell`, in the Lab only: "Tes choix de visite ont été conservés" would be untrue before B03 keeps a guest's choices (Stage 1), so until then the app opens on the new guest's variant (`app/index.tsx`); the Lab shows it from fixtures. F02's "Heureux de te revoir !" was masculine; handoff 2's F01 reads "Bon retour sur Mon Bro !" (T47); `B01-invite-de-retour-bas` shows its foot; In handoff 2's brief; the Lab's build follows handoff 1's F02 until `app/st1-frames` rebuilds it from F01; `app/st1-preferences` then ships it on the real launch; Rebuilt by `app/st1-frames` from F01 of handoff 2: "Bon retour sur Mon Bro !", still in the Lab only until `app/st1-preferences` ships it on the real launch; Shipped on the real launch by `app/st1-preferences` (`app/index.tsx`) when the phone holds a guest's choices (`mb.guest.v1`), with the city and zones in one line; no phone holds any until slice 4's Moi, invité lets a guest pick zones |
| B01 / Lien conservé | `B01-lien-conserve` | Preserved link | | `screens/B01-lien-conserve.png`, F03 of handoff 1 | built | A shared link survives sign-in (T19); Built by `app/st0-shell`, in the Lab only: no route keeps a shared link before the public pages and app links (Stages 4 and 5); `B01-lien-conserve-bas` shows its foot |

### B02 · Sign in (Connexion)

ux §24 · app lane · Stage 0. The spec's variants: Invalid code, resend timer, lost number, interrupted verification.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B02 / Numéro | `B02-numero` | Phone entry (ux §04) | | `screens/B02-numero.png`, F04 of handoff 1 | built | +226 prefix labelled; Built by `app/st0-shell`: `src/screens/SignInNumber.tsx`; the frame's "Numéro fictif pour cette maquette" note isn't shipped; the number's hint and the refusals (invalid, offline, too many tries with the server's wait or "plus tard", unavailable) are new copy; a refused number is the field's error, the others a panel apart as sheet 12's recoverable error draws it (the warning triangle, or sheet 12's offline picture, in its circle, the words in ink, a critical edge), built from components, and a wait holds the buttons until it ends (both B02 steps); Lab states `B02-numero-hors-ligne`, `B02-numero-trop-d-essais` (a 42-second wait) and `B02-numero-bas` (the foot, with both links); while the number is sent the button shows "Envoi en cours…" beside its spinner (sheet 02a); F04 draws the field focused, the Lab shows it at rest; F04's one link "Conditions et confidentialité" is two, "Conditions d’utilisation" and "Politique de confidentialité", opening the site's `/conditions` and `/confidentialite` (FQ28's two pages); the field is read-only while the number is sent |
| B02 / Code | `B02-code` | Code entry, masked destination (ux §04) | | `screens/B02-code.png`, F05 of handoff 1, with `screens/B02-code-320.png` (F57) and `screens/B02-code-200.png` (F58) | built | Built by `app/st0-shell`: `src/screens/SignInCode.tsx`; an empty cell shows F05's dot and a typed one its digit; "Vérifier mon code" with fewer than six digits says "Entre les six chiffres du code." on the field (new copy; Lab state `B02-code-incomplet`), and a service that doesn't answer shows sheet 12's panel (`B02-code-indisponible`); F05 draws the field focused, and the Lab shows it at rest, as focus would open the keyboard over the screenshot; "Besoin d’aide ?" opens the site's `/aide` (FQ28); `app/st1-frames`: the cells masked, as handoff 2's notes say ("la présentation masquée de handoff 1 pour le code acheteur") and the frames' own script writes each cell (`value[i] ? '•' : '–'`): a dot for a typed digit, a dash for an empty cell; the screen reader hears how many digits are typed, never which; Studio's code keeps its digits (handoff 2's Q3); the Lab types the code, as F05 draws six dots under that script; the field tells a screen reader how many digits are typed, and whether TalkBack also reads the digits from the input under the cells is to check on a phone |
| B02 / Code invalide | `B02-code-invalide` | Invalid code | | `screens/B02-code-invalide.png`, F06 of handoff 1 | built | Built by `app/st0-shell`: a wrong or expired code clears the cells and shows one message (`src/signin/machine.ts`); `app/st1-frames`: empty cells show the frames' dash; F06 draws six dots, which under the frames' script means the wrong code kept, while the build clears it (Stage 0's rule, so the buyer types the new code into empty cells): a difference, for the next handoff |
| B02 / Renvoi en attente | `B02-renvoi-en-attente` | Resend timer | | `screens/B02-renvoi-en-attente.png`, F07 of handoff 1 | built | The timer comes from the server (T21); Built by `app/st0-shell`: the wait is counted from the answer's `server_time` (`src/signin/clock.ts`); `app/st1-frames`: empty cells show the frames' dash; the Lab types the code, as F07 draws six dots |
| B02 / Numéro perdu | `B02-numero-perdu` | Lost number | | `screens/B02-numero-perdu.png`, F08 of handoff 1 | built | Recovery path (spec §32); Built by `app/st0-shell`: recovery has no route in Stage 0's contract, so "Commencer la récupération" stays disabled with its reason beside it; "Contacter l’assistance" opens the site's `/aide` |
| B02 / Vérification interrompue | `B02-verification-interrompue` | Interrupted verification | | `screens/B02-verification-interrompue.png`, F09 of handoff 1 | built | Built by `app/st0-shell`: a verification left before the code was entered is kept in secure storage until its code expires, and resumes here; F09's empty cells show a dash, F05's to F07's a dot: the build uses the dot throughout; F09's "Ton numéro et le lien que tu consultais sont conservés" shows only when a link was kept (the Lab), so until links open the app (Stages 4 and 5) the app says "Ton numéro est conservé." (new copy); `app/st1-frames`: the dash for an empty cell and the dot for a typed digit, as the frames' script writes them (handoff 2's F04 and F05 settle it) |
| B02 / Numéro / Hors ligne | `B02-numero-hors-ligne` | No connection (spec §22) | | `screens/B02-numero-hors-ligne.png`, F02 of handoff 2 | built | Built from components by `app/st0-shell` (Lab state `B02-numero-hors-ligne`): sheet 12's recoverable-error panel, the number kept; In handoff 2's brief; F02 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; handoff 2's D2: "Numéro fictif pour cette maquette." is the mockup's caption, not copy; Rebuilt by `app/st1-frames` from F02: the critical panel "Connexion impossible", "Ton numéro est conservé. Vérifie ta connexion puis réessaie.", "Dernier essai · 2 décembre à 08:40" (the phone's clock when the try failed, in branch time with `packages/domain`'s `formatDateTime`: no server time exists for a try that never reached it, and it decides nothing, T1) and "Réessayer", which sends the number again, in the dock's place; the lead and the terms lines step aside, as F02 draws; the number step with the service down takes F04's panel with "Le service des codes est indisponible pour le moment. Ton numéro est conservé. Réessaie plus tard." (new copy) |
| B02 / Numéro / Trop d'essais | `B02-numero-trop-d-essais` | Too many codes asked (spec §32) | | `screens/B02-numero-trop-d-essais.png`, F03 of handoff 2 | built | Built from components by `app/st0-shell` (Lab state `B02-numero-trop-d-essais`): the server's wait (T21); In handoff 2's brief; F03 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; handoff 2's D2: "Numéro fictif pour cette maquette." and "Délai transmis par le serveur" are the mockup's captions, not copy; Rebuilt by `app/st1-frames` from F03: the wait's panel on the neutral surface with the clock, "Le renvoi sera disponible à la fin du délai indiqué." while the server's wait runs (left out with "Réessaie plus tard.", as the server gave no wait), "Recevoir mon code" held under it in the dock's place, and "Modifier mon numéro", which puts the focus in the number field; no lead or terms lines, as F03 draws; the code step's rate limit takes the same panel with "Vérifier mon code" and the resend held under it (new layout, no frame) |
| B02 / Code / Indisponible | `B02-code-indisponible` | Service unavailable (spec §22) | | `screens/B02-code-indisponible.png`, F04 of handoff 2 | built | Built from components by `app/st0-shell` (Lab state `B02-code-indisponible`); In handoff 2's brief; F04 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Rebuilt by `app/st1-frames` from F04: the code kept and masked, "Vérification indisponible", F04's line, "Dernier essai" and "Réessayer", which verifies the kept code again, then "Modifier mon numéro" and "Besoin d’aide ?", no resend and no dock; "Réessayer" reads as a button to a screen reader; the code step offline reads "Connexion impossible" and "Ton code saisi est conservé. Vérifie ta connexion puis réessaie.", and a new code that couldn't be asked for says the number is kept and "Réessayer" asks again, with "Vérifier mon code" kept in the dock, as the code typed may still be good (new copy, no frame) |
| B02 / Vérification interrompue / Sans lien | `B02-verification-interrompue-sans-lien` | Interrupted, no link kept | | `screens/B02-verification-interrompue-sans-lien.png`, F05 of handoff 2 | built | Built from components by `app/st0-shell`: "Ton numéro est conservé." in place of F09's kept link (`src/screens/SignInCode.tsx` without a kept link); not yet a Lab state: Stage 1's `app/st1-frames` adds it; In handoff 2's brief; F05 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Lab state `B02-verification-interrompue-sans-lien` from `app/st1-frames`, beside F05; empty cells show F05's dash |

### B03 · Preferences (Préférences)

ux §24 · app lane · Stage 1. The spec's variants: Guest selections restored, inactive locality, no zone chosen.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B03 / Nom et ville | `B03-nom-et-ville` | Name and city (ux §04) | | `screens/B03-nom-et-ville.png`, F10 of handoff 1 | built | Built by `app/st1-preferences` (`app/preferences.tsx`, `src/prefs/PreferencesFlow.tsx`, `src/screens/Preferences.tsx`), opened over the destination by the tabs' gate once `GET /v1/me` answers `profile_complete: false` (`docs/plans/stage-1-app-preferences.md`). Differences for the next handoff: F10's annotation sends Android's Back to the sign-in, but B02 leaves the stack once signed in, so Back on step 1 leaves B03 for the destination; the city list under "Ville" (one choice each, "Localité non desservie" under an inactive city) is built from sheet 08, F10 draws only the field; new copy "Indique ton prénom." and "Ce prénom ne peut pas être enregistré. Modifie-le puis réessaie." |
| B03 / Zones | `B03-zones` | Default zones, "Où fais-tu tes achats ?" (ux §04) | | `screens/B03-zones.png`, F11 of handoff 1, with `screens/B03-zones-320.png` (F59) and `screens/B03-zones-200.png` (F60) | built | Built by `app/st1-preferences` (`app/preferences.tsx`, `src/prefs/PreferencesFlow.tsx`, `src/screens/Preferences.tsx`), opened over the destination by the tabs' gate once `GET /v1/me` answers `profile_complete: false` (`docs/plans/stage-1-app-preferences.md`). The search ignores accents, case and the apostrophe's form, and finds nothing with sheet 05's "Aucune zone trouvée"; a zone the search hides stays ticked and counted. New copy: "Une zone choisie n'est plus disponible. Vérifie ta sélection puis réessaie." (`ZONE_NOT_ACTIVE`) and "Ton profil vient de changer. Vérifie tes choix puis réessaie." (`VERSION_CONFLICT`). The zones come in the API's order, by name (Gounghin, Ouaga 2000, Patte d’Oie, Pissy), where F11 lists Ouaga 2000 last |
| B03 / Intérêts | `B03-interets` | Optional interests (ux §04) | | `screens/B03-interets.png`, F12 of handoff 1 | built | Skippable; Built by `app/st1-preferences` (`app/preferences.tsx`, `src/prefs/PreferencesFlow.tsx`, `src/screens/Preferences.tsx`), opened over the destination by the tabs' gate once `GET /v1/me` answers `profile_complete: false` (`docs/plans/stage-1-app-preferences.md`). The top-level categories (`GET /v1/categories`, no `parent_id`) as chips; F12 draws other categories than the contract's five, which the build shows. "Passer cette étape" saves nothing; "Terminer" saves only a change. The chips are sheet 08's, 48 points high, taller than F12 draws them |
| B03 / Choix d'invité restaurés | `B03-choix-d-invite-restaures` | Guest selections restored | | `screens/B03-choix-d-invite-restaures.png`, F13 of handoff 1 | built | Built by `app/st1-preferences` (`app/preferences.tsx`, `src/prefs/PreferencesFlow.tsx`, `src/screens/Preferences.tsx`), opened over the destination by the tabs' gate once `GET /v1/me` answers `profile_complete: false` (`docs/plans/stage-1-app-preferences.md`). In place of step 2 when the guest's city (`mb.guest.v1`, `src/prefs/guest.ts`) is the one chosen, with only its zones still open; B03 reads and deletes the guest's choices as it opens, so they're offered once. Live once slice 4's Moi, invité lets a guest pick zones; the Lab shows it from fixtures meanwhile. F13's "Ton lien est conservé" card and "Continuer vers le Plan d'offre" are left out until W01 keeps shared links (Stage 3): the dock says "Continuer" |
| B03 / Localité inactive | `B03-localite-inactive` | Inactive locality | | `screens/B03-localite-inactive.png`, F14 of handoff 1 | built | Built by `app/st1-preferences` (`app/preferences.tsx`, `src/prefs/PreferencesFlow.tsx`, `src/screens/Preferences.tsx`), opened over the destination by the tabs' gate once `GET /v1/me` answers `profile_complete: false` (`docs/plans/stage-1-app-preferences.md`). From a city listed inactive, `LOCALITY_NOT_ACTIVE` on `GET /v1/zones` or the save, or an open city with no open zone; what `dev` shows until a city is opened in S01. Differences for the next handoff: the field names the city chosen where F14 reads "Localité non desservie" (that line moves under it); "Choisir Ouagadougou" names the first open city and is left out when none is |
| B03 / Aucune zone | `B03-aucune-zone` | No zone chosen | | `screens/B03-aucune-zone.png`, F15 of handoff 1 | built | Built by `app/st1-preferences` (`app/preferences.tsx`, `src/prefs/PreferencesFlow.tsx`, `src/screens/Preferences.tsx`), opened over the destination by the tabs' gate once `GET /v1/me` answers `profile_complete: false` (`docs/plans/stage-1-app-preferences.md`). Nothing is sent. Difference for the next handoff: F15 drops step 2's lead line "Choisis les zones où tu peux te rendre."; the build keeps it |
| B03 / Hors ligne | `B03-hors-ligne` | Offline or unavailable (spec §22) | | | built from components | New state, built from components by `app/st1-preferences`: step 2 when its zones can't be read, with B02's failure panel (handoff 2's F02), "Connexion impossible" or "Service indisponible", "Tes choix sont conservés sur cet écran." and "Réessayer", which repeats the read or the save that failed; offline, the step's button is disabled with "Tu es hors ligne. Reconnecte-toi pour enregistrer." above it (T52). For the next handoff |

### B04 · Accueil (Accueil)

ux §24, §05 · app lane · Stage 1. The spec's variants: Pending debit, pickup due, sparse market, stale data.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B04 / Entrée | `B04-entree` | Home at entry (render) | `ux-v1/B04-entree.png` | `screens/B04-entree.png`, F01 of handoff 0 | received 0 | KD1, KD2, KD15; In handoff 0's brief |
| B04 / Suite | `B04-suite` | Home further down (render) | `ux-v1/B04-suite.png` | `screens/B04-suite.png`, F02 of handoff 0 | received 0 | KD3, KD15; In handoff 0's brief |
| B04 / Paiement en attente | `B04-paiement-en-attente` | Pending debit |  | | spec only | First on Home (T53) |
| B04 / Retrait du jour | `B04-retrait-du-jour` | Pickup due |  |  | requested 3 | First on Home (T53); In handoff 3's brief (part 1) |
| B04 / Peu d'offres | `B04-peu-d-offres` | Sparse market | | `screens/B04-peu-d-offres.png`, F19 of handoff 1, with `screens/B04-peu-d-offres-200.png` (F48 of handoff 2) | built | Honest empty state (T53, planned: proven once Accueil reads shops' offers); Built by `app/st0-shell`: `src/screens/Home.tsx`, Accueil's Stage 0 state; "Voir tout" beside Les Plans d’offre and Les Plans d’achat (read as "Voir tous les Plans d’offre" and "Voir tous les Plans d’achat") and the "Les bons plans" card open Bons plans on that kind of plan; the frame's search field and its other actions for features not built yet ("Comparer" beside Le Prix du Jour, "Trouve-moi ça", "Élargir la recherche", "Créer un Plan d’achat", "Demander le prix") are left out rather than shown as dead ends, and the "Le Prix du Jour" card stays inert until Le Prix du Jour is built (Stage 3), and the three panels' lines say what will appear instead, as no shop answers yet and a guest has no zones (new copy); the Lab shows Ben's name and zones, the app neither until B03 and the profile join (Stage 1); "Voir tout" and its section's title each take a share of the heading's line and wrap within it with large text; `B04-peu-d-offres-bas` shows the foot, with the third panel; its 200 % frame (the tab bar) in handoff 2's brief; F48 of handoff 2 draws it at 200 % with the tab bar in two rows of two (handoff 2's Q2): `app/st1-frames` builds that; the Stage 0 build shrinks the tab labels together instead; `app/st1-frames` built the tab bar at 200 % from F48: two rows of two, each item 80 points high, the labels at the phone's size; between 100 % and 200 % (Android's 130 % on a narrow phone, a size no frame draws), the labels shrink together to 85 % of their size before the bar wraps, not shot by the `app` workflow (100 % and 200 % only): for the next handoff; `app/st1-home-moi` gives it the buyer's own name and zones: a signed-in profile's first name and Mes zones (`GET /v1/me`), or a guest's zones kept on the phone (`src/prefs/scope.ts`); Recherches (B08) and Bons plans (B15) show the same zones under their panels |
| B04 / Données anciennes | `B04-donnees-anciennes` | Stale data |  | `screens/B04-donnees-anciennes.png`, F20 of handoff 1 | built | Built by `app/st1-home-moi` (`src/screens/Home.tsx`, `app/(acheteur)/accueil.tsx`): signed in and offline, or the profile's last read failed offline, F20's panel above Home: "Hors connexion", "Dernière actualisation · {when}" with the time of the profile's last answer from the server (T1), in branch time (`formatDateTime`; a screen reader hears the full date, T4), and "Réessayer", which reads the profile again; a guest's Home reads nothing from the network, so it shows none. Differences for the next handoff: F20's line "Les offres ci-dessous viennent de ta dernière visite." reads "Les informations ci-dessous viennent de ta dernière visite.", as Home shows no offers yet; the search field, Trouve-moi ça and the two plan cards F20 draws arrive with their stages (as B04 / Peu d'offres); handoff 1's D1 (amounts) applies once Home shows any |

### B05 · Global search (Recherche)

ux §24 · app lane · Stage 2. The spec's variants: Correct extraction, media denied, empty result, offline draft. Since FQ52 (decided 11 December 2026), Trouve-moi ça's entry from Home: its results are catalog products, never shops, prices or plans (T66; ai §7.1).

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B05 / Résultats | `B05-resultats` | Results |  |  | requested 3 | In handoff 3's brief (part 1); catalog products with their labelled photos (T71) and the count of branches in the buyer's zones that registered a matching product (ai §7.3), no shop, price, quote or plan (FQ52, T66; `docs/plans/stage-2-app.md` slice 4) |
| B05 / Modèle à préciser | `B05-modele-a-preciser` | Ambiguous product, variant confirmation (cat §15; ai §19) |  |  | requested 3 | New: a family's exact models with their photos and only what tells them apart, beside the family itself, any brand (cat §2.2; ai §5.2); `docs/plans/stage-2-app.md` slice 4; In handoff 3's brief (part 1) |
| B05 / Corriger l'extraction | `B05-corriger-l-extraction` | Correct extraction |  |  | spec only | Needs AI extraction, off by default (FQ14); FQ14 is decided by the founder's specifications: AI guidance is Stage 2A's (ADR-050), so this is its state, for Stage 2A's own handoff |
| B05 / Média refusé | `B05-media-refuse` | Media denied |  |  | spec only | A text path stays (spec §4); superseded on 11 December 2026: "FQ14 (Stage 5 at the earliest): search is typed while its default stands, so not in handoff 3"; the composer's refused camera keeps the photo library and the text (B06); voice is Stage 2A's (ADR-050; T70), so this is its state, for Stage 2A's own handoff |
| B05 / Aucun résultat | `B05-aucun-resultat` | Empty result |  |  | requested 3 | Offers Trouve-moi ça; In handoff 3's brief (part 1); since FQ52 and FQ55: no catalog product matches, the text kept, a catalog suggestion and a private draft, nothing sent to any shop (cat §6.3), in place of ux §23's "Aucune offre récente dans tes zones." |
| B05 / Brouillon hors ligne | `B05-brouillon-hors-ligne` | Offline draft |  |  | requested 3 | In handoff 3's brief (part 1) |

### B06 · Request (Trouve-moi ça)

ux §24, §06, §07 · app lane · Stage 2. The spec's variants: Saved draft, quantity change, invalid amount, media upload retry.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B06 / Étape 1 | `B06-etape-1` | Composer (render) | `ux-v1/B06-etape-1.png` |  | requested 3 | Catalog first: the chosen product with its labelled photo, the category's attributes with "Je ne sais pas" for a preference, the description kept, "Ton budget reste privé." beside the budget (T64; ai §5.2, §7.3; FQ66); KD16, KD17; In handoff 3's brief (part 1), with its 200 % frame |
| B06 / Brouillon enregistré | `B06-brouillon-enregistre` | Saved draft |  |  | requested 3 | In handoff 3's brief (part 1) |
| B06 / Quantité modifiée | `B06-quantite-modifiee` | Quantity change |  |  | requested 3 | The budget is a total for the quantity (spec §4); In handoff 3's brief (part 1) |
| B06 / Montant invalide | `B06-montant-invalide` | Invalid amount |  |  | requested 3 | In handoff 3's brief (part 1) |
| B06 / Photo à renvoyer | `B06-photo-a-renvoyer` | Media upload retry |  |  | requested 3 | In handoff 3's brief (part 1) |
| B06 / Produit à suggérer | `B06-produit-a-suggerer` | No catalog match: a suggestion (cat §6.3, §15) |  |  | requested 3 | New (FQ55): the product suggested to Mon Bro's catalog team, an optional private photo, the request kept as a private draft, nothing sent to any shop; In handoff 3's brief (part 1) |
| B06 / Suggestion envoyée | `B06-suggestion-envoyee` | Suggestion sent (cat §6.3) |  |  | requested 3 | New (FQ55): the draft stays private in Recherches; the buyer checks and publishes once the product is in the catalog; In handoff 3's brief (part 1) |

### B07 · Coverage and publish (Zones et aperçu)

ux §24, §06 · app lane · Stage 2. The spec's variants: Defaults, one-off additions, duplicate submit, published confirmation.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B07 / Zones par défaut | `B07-zones-par-defaut` | Defaults |  |  | requested 3 | In handoff 3's brief (part 1); with the count of branches in them that registered a matching product (ai §7.3) |
| B07 / Zones ajoutées | `B07-zones-ajoutees` | One-off additions |  |  | requested 3 | "Pour cette recherche"; In handoff 3's brief (part 1) |
| B07 / Aperçu boutique | `B07-apercu-boutique` | What branches will see, and "Visible uniquement par toi" (ux §06) |  |  | requested 3 | No budget in the shops' preview (T8); In handoff 3's brief (part 1); titled "Vérifie ta recherche" (ai §7.3): the official photo labelled, the product, attributes, condition, quantity, zones, the budget only in "Visible uniquement par toi" with "Ton budget reste privé.", and the count of branches it reaches |
| B07 / Aucune boutique | `B07-aucune-boutique` | No eligible merchant (cat §15; ai §7.2, §19) |  |  | requested 3 | New: "Aucun produit correspondant n’a encore été trouvé dans tes zones." (ai §7.3), with edit, add zones or keep the draft; nothing published or sent by category (ai §7.2; T65); In handoff 3's brief (part 1) |
| B07 / Coordonnées détectées | `B07-coordonnees-detectees` | Visible text that seems to hold personal contact details, a phone number for example: warned before publishing (spec §4, T14) |  |  | requested 3 | Stage 2 (`docs/plans/stage-2-app.md`); In handoff 3's brief (part 1) |
| B07 / Envoi en double | `B07-envoi-en-double` | Duplicate submit |  |  | requested 3 | One request per key (T54); In handoff 3's brief (part 1) |
| B07 / Recherche publiée | `B07-recherche-publiee` | Published confirmation |  |  | requested 3 | In handoff 3's brief (part 1); only the shops in these zones that registered a matching product answer (T65) |

### B08 · Recherches (Recherches)

ux §24, §06 · app lane · Stage 2. The spec's variants: No replies, new reply, paused/reserved, closed, expired, reopen.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B08 / Aucune réponse | `B08-aucune-reponse` | No replies |  |  | requested 3 | In handoff 3's brief (part 1) |
| B08 / Nouvelle offre | `B08-nouvelle-offre` | New reply |  |  | requested 3 | "2 offres" differs from a new match or message; In handoff 3's brief (part 1) |
| B08 / En pause ou réservée | `B08-en-pause-ou-reservee` | Paused/reserved |  |  | requested 3 | In handoff 3's brief (part 1) |
| B08 / Fermée | `B08-fermee` | Closed |  |  | requested 3 | In handoff 3's brief (part 1) |
| B08 / Expirée | `B08-expiree` | Expired |  |  | requested 3 | In handoff 3's brief (part 1) |
| B08 / Rouverte | `B08-rouverte` | Reopen |  |  | requested 3 | Only on explicit renewal (T26); In handoff 3's brief (part 1) |
| B08 / Suggestion en revue | `B08-suggestion-en-revue` | Private draft waiting on its catalog suggestion (cat §6.3) |  |  | requested 3 | New (FQ55): marked as a draft no shop sees, with the suggestion's state; In handoff 3's brief (part 1) |
| B08 / Informations demandées | `B08-informations-demandees` | The catalog team asks about a suggestion (cat §6.1) |  |  | requested 3 | New: the message and the buyer's answer, the draft still private (cat §6.1, "the submitter can respond"; the web lane's S02 / Informations demandées asks a buyer too); `docs/plans/stage-2-app.md` slice 4; In handoff 3's brief (part 1) |
| B08 / Produit ajouté | `B08-produit-ajoute` | The suggested product approved (cat §6.3) |  |  | requested 3 | New (FQ55): the product as the catalog names it, beside the draft, for the buyer to check and publish; In handoff 3's brief (part 1) |
| B08 / Aucune recherche | `B08-aucune-recherche` | First-use empty (spec §22) |  | `screens/B08-aucune-recherche.png`, F06 of handoff 2 | built | Built from components by `app/st0-shell`: Recherches before any request (Trouve-moi ça joins in Stage 2), titled as sheet 12's first-use state ("Aucune recherche pour le moment"); the sheet's body ("Dis-nous ce que tu veux…") and its "Créer une recherche" wait for Trouve-moi ça, so the body says what the tab will hold instead; for the next handoff; In handoff 2's brief; F06 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Rebuilt by `app/st1-frames` from F06: "Tes recherches et les réponses des boutiques apparaîtront ici.", with the buyer's zones under it once B03 gives them (the Lab shows Ben's); Stage 2's slice 4 adds the way to Trouve-moi ça from Home's search (B05, FQ52) |

### B09 · Offer compare and thread (Comparer les offres)

ux §24, §06, §07 · app lane · Stage 2. The spec's variants: Alternatives, stale revision, expired offer, unanswered thread.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B09 / Comparer | `B09-comparer` | Comparison (render) | `ux-v1/B09-comparer.png` | `screens/B09-comparer.png`, F03 of handoff 0 | received 0 | KD4, KD5; In handoff 0's brief |
| B09 / Offre | `B09-offre` | One offer opened from the comparison: reserve, ask, decline (ux §06) |  |  | requested 3 | Stage 2 (`docs/plans/stage-2-app.md`); In handoff 3's brief (part 1), with its 200 % frame; the official photo labelled apart from the shop's actual-item photos (T71), and the product as the offer names it (its catalog snapshot, T72) |
| B09 / Alternative | `B09-alternative` | Alternatives |  |  | requested 3 | Labelled "Alternative" (T28); In handoff 3's brief (part 1); another product the offering branch registered, offered because the request welcomes alternatives (spec §5) |
| B09 / À reconfirmer | `B09-a-reconfirmer` | Stale revision |  |  | requested 3 | Can't reserve (T26); In handoff 3's brief (part 1) |
| B09 / Offre retirée | `B09-offre-retiree` | An offer whose branch isn't eligible for the revised request (FQ69) |  |  | requested 3 | New: "Cette offre n’est plus disponible pour ta recherche modifiée.", readable in history with its actions disabled, no reason (FQ69; T26, T27, T65); In handoff 3's brief (part 1) |
| B09 / Offre modifiée | `B09-offre-modifiee` | The shop revised its offer: "La boutique a modifié son offre.", compared before any reservation (ux §23; T27) |  |  | requested 3 | Stage 2 (`docs/plans/stage-2-app.md`); In handoff 3's brief (part 1) |
| B09 / Offre expirée | `B09-offre-expiree` | Expired offer |  |  | requested 3 | Readable, action disabled (T27); In handoff 3's brief (part 1) |
| B09 / Conversation | `B09-conversation` | Private thread |  |  | requested 3 | One buyer, one branch (T10); In handoff 3's brief (part 1) |
| B09 / Conversation sans réponse | `B09-conversation-sans-reponse` | Unanswered thread |  |  | requested 3 | In handoff 3's brief (part 1) |

### B10 · Daily catalog (Catalogue du jour)

ux §24, §08 · app lane · Stage 3. The spec's variants: Brand ambiguity, unsupported pack, no matching product.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B10 / Produits | `B10-produits` | Exact product and pack |  | | spec only |  |
| B10 / Marque à préciser | `B10-marque-a-preciser` | Brand ambiguity |  | | spec only |  |
| B10 / Format non suivi | `B10-format-non-suivi` | Unsupported pack |  | | spec only |  |
| B10 / Aucun produit | `B10-aucun-produit` | No matching product |  | | spec only | Offers a variant or Trouve-moi ça |

### B11 · Comparison (Comparaison)

ux §24, §08 · app lane · Stage 3. The spec's variants: One quote, several, none current, offline cache.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B11 / Plusieurs prix | `B11-plusieurs-prix` | Several quotes (render) | `ux-v1/B11-plusieurs-prix.png` | `screens/B11-plusieurs-prix.png`, F04 of handoff 0 | received 0 | KD6, KD8; In handoff 0's brief |
| B11 / Un seul prix | `B11-un-seul-prix` | One quote |  | | spec only | "1 boutique" |
| B11 / Aucun prix | `B11-aucun-prix` | None current |  | | spec only | "Aucun prix récent dans tes zones." then Demander le prix (T2) |
| B11 / Cache hors ligne | `B11-cache-hors-ligne` | Offline cache |  | | spec only | Reservation and inquiry disabled (T52) |

### B12 · Inquiry (Demande de prix)

ux §24, §08 · app lane · Stage 3. The spec's variants: Submitted, duplicate, reply restricted, published retail quote.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B12 / Envoyée | `B12-envoyee` | Submitted |  | | spec only | "Demande envoyée aux boutiques concernées." |
| B12 / Déjà demandée | `B12-deja-demandee` | Duplicate |  | | spec only | Reuses the active inquiry |
| B12 / Réponse privée | `B12-reponse-privee` | Reply restricted |  | | spec only | "Réponse privée de [boutique]" (T11) |
| B12 / Prix publié | `B12-prix-publie` | Published retail quote |  | | spec only |  |

### B15 · Bons plans (Bons plans)

ux §24, §10 · app lane · Stage 6. The spec's variants: Empty zones, either plan type, closed object, restored filters.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B15 / Plans d'offre | `B15-plans-d-offre` | Plans d'offre (render) | `ux-v1/B15-plans-d-offre.png` | `screens/B15-plans-d-offre.png`, F05 of handoff 0 | received 0 | KD1, KD2, KD15; In handoff 0's brief; Handoff 0's D1: the rice and solar-kit cards show placeholders ("À confirmer"); the build gives each card the first card's anatomy with fixture values and the exact variant (`docs/design/handoff-0/check.md`) |
| B15 / Plans d'achat | `B15-plans-d-achat` | Plans d'achat (render) | `ux-v1/B15-plans-d-achat.png` | `screens/B15-plans-d-achat.png`, F06 of handoff 0 | received 0 | KD15; Stage 7; In handoff 0's brief |
| B15 / Aucun plan dans tes zones | `B15-aucun-plan-dans-tes-zones` | Empty zones |  | `screens/B15-aucun-plan-dans-tes-zones.png`, F07 of handoff 2 | built | Create stays available (from Stage 7, when creating a Plan d'achat exists); Built from components by `app/st0-shell`: Bons plans' Stage 0 state, both segments (Lab states `B15-aucun-plan-dans-tes-zones` and `B15-aucun-plan-d-achat`), with F19's shop and bag pictures, without the create action until Stage 7; for the next handoff; In handoff 2's brief; F07 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Rebuilt by `app/st1-frames` from F07: "Les bons plans" with "Plus on est nombreux, moins on paie.", the segment, "Aucun Plan d’offre dans tes zones", "Les Plans d’offre des boutiques de tes zones apparaîtront ici." (new copy) and the zones, under F07's tag; F07's line ("Élargis tes zones pour voir les Plans d’offre disponibles.") waits for Mes zones (`app/st1-preferences`), as nothing in the app lets a buyer widen them yet; F07's "Mes plans", "Élargir la recherche" and "Créer un Plan d’achat" are left out until the stages that build them (Stage 7 for creating a Plan d'achat), rather than lead nowhere |
| B15 / Plan clôturé | `B15-plan-cloture` | Closed object |  | | spec only |  |
| B15 / Filtres restaurés | `B15-filtres-restaures` | Restored filters |  | | spec only |  |
| B15 / Aucun plan d'achat | `B15-aucun-plan-d-achat` | Empty, Plans d'achat segment | | `screens/B15-aucun-plan-d-achat.png`, F08 of handoff 2 | built | Built from components by `app/st0-shell` (Lab state `B15-aucun-plan-d-achat`); In handoff 2's brief; F08 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Rebuilt by `app/st1-frames` from F08: "Aucun Plan d’achat pour le moment", "Les Plans d’achat apparaîtront ici." and the zones; F08's second sentence ("Tu peux aussi réunir les personnes qui cherchent le même produit.") and "Créer un Plan d’achat" come back together in Stage 7 |

### B16 · Campaign detail (Plan d'offre)

ux §25, §11, §12 · app lane · Stage 6. The spec's variants: Below minimum, next tier, full due to holds, closed, canceled.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B16 / Paliers / Acompte | `B16-paliers-acompte` | Detail with tiers, deposit edition (render) | `ux-v1/B16-paliers-acompte.png` | `screens/B16-paliers-acompte.png`, F07 of handoff 0, with `screens/B16-paliers-acompte-320.png` (F09) and `screens/B16-paliers-acompte-200.png` (F10) | received 0 | The next tier shows here ("Encore 3…"); In handoff 0's brief |
| B16 / Paiement intégral | `B16-paiement-integral` | Full-prepayment edition (render) | `ux-v1/B16-paiement-integral.png` | `screens/B16-paiement-integral.png`, F08 of handoff 0 | received 0 | In handoff 0's brief |
| B16 / Sous le minimum | `B16-sous-le-minimum` | Below minimum |  | | spec only |  |
| B16 / Complet | `B16-complet` | Full due to holds |  | | spec only | "Toutes les places sont prises pour le moment" (T37) |
| B16 / Clôturé | `B16-cloture` | Closed |  | | spec only | Join and share replaced by status (ux §12) |
| B16 / Annulé | `B16-annule` | Canceled |  | | spec only |  |

### B17 · Checkout review (Confirmer ma participation)

ux §25, §11, §12 · app lane · Stage 6. The spec's variants: Deposit, full prepayment, fees, out-of-zone pickup, changed quote, ineligible buyer.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B17 / Acompte / Consentement accepté | `B17-acompte-consentement-accepte` | Deposit, consent given (render) | `ux-v1/B17-acompte-consentement-accepte.png` | `screens/B17-acompte-consentement-accepte.png`, F12 of handoff 0 | received 0 | KD15; Stand-in network "Réseau A · exemple"; In handoff 0's brief |
| B17 / Acompte / Consentement à donner | `B17-acompte-consentement-a-donner` | Deposit, consent unchecked (ux §03) | | `screens/B17-acompte-consentement-a-donner.png`, F11 of handoff 0 | received 0 | In handoff 0; In handoff 0's brief |
| B17 / Paiement intégral | `B17-paiement-integral` | Full prepayment |  | | spec only |  |
| B17 / Avec frais | `B17-avec-frais` | Fees |  | | spec only |  |
| B17 / Retrait hors zone | `B17-retrait-hors-zone` | Out-of-zone pickup |  | | spec only | Explicit acceptance (T18) |
| B17 / Offre modifiée | `B17-offre-modifiee` | Changed quote |  | | spec only | Consent cleared (T33) |
| B17 / Acheteur non éligible | `B17-acheteur-non-eligible` | Ineligible buyer |  | | spec only |  |

### B18 · Provider authorization (Autorisation)

ux §25, §11 · app lane · Stage 6. The spec's variants: Leaving app, user returns, timeout, provider unavailable.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B18 / Vers le prestataire | `B18-vers-le-prestataire` | Leaving app |  | | spec only | The simulated partner's page in dev (ADR-009) |
| B18 / Retour dans l'app | `B18-retour-dans-l-app` | User returns |  | | spec only |  |
| B18 / Délai dépassé | `B18-delai-depasse` | Timeout |  | | spec only |  |
| B18 / Prestataire indisponible | `B18-prestataire-indisponible` | Provider unavailable |  | | spec only |  |

### B19 · Payment status (Suivi du paiement)

ux §25, §13, §14 · app lane · Stage 6. The spec's variants: Pending, verified/with seat, failed, debit without seat.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B19 / Paiement en vérification | `B19-paiement-en-verification` | Pending (render) | `ux-v1/B19-paiement-en-verification.png` | `screens/B19-paiement-en-verification.png`, F13 of handoff 0 | received 0 | No second debit prompt (T33); In handoff 0's brief |
| B19 / Confirmé | `B19-confirme` | Verified, with seat |  | | spec only | Only on partner evidence (T34) |
| B19 / Échoué | `B19-echoue` | Failed |  | | spec only |  |
| B19 / Débit sans place | `B19-debit-sans-place` | Debit without seat |  | | spec only | "Paiement reçu, aucune place disponible." |

### B20 · My participation (Ma participation)

ux §25, §12 · app lane · Stage 6. The spec's variants: Before/after cutoff, cancellation pending, closing verification.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B20 / Acompte confirmé | `B20-acompte-confirme` | After a confirmed deposit (render) | `ux-v1/B20-acompte-confirme.png` | | render |  |
| B20 / Après la date limite | `B20-apres-la-date-limite` | After cutoff |  | | spec only |  |
| B20 / Annulation en cours | `B20-annulation-en-cours` | Cancellation pending |  | | spec only |  |
| B20 / Vérification des derniers paiements | `B20-verification-des-derniers-paiements` | Closing verification |  | | spec only |  |

### B21 · Campaign outcome (Résultat)

ux §25, §13, §14 · app lane · Stage 6. The spec's variants: Successful deposit/prepaid, minimum missed, merchant canceled, refund owed.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B21 / Prix final / Remboursement en cours | `B21-prix-final-remboursement-en-cours` | Successful prepaid, refund owed (render) | `ux-v1/B21-prix-final-remboursement-en-cours.png` | `screens/B21-prix-final-remboursement-en-cours.png`, F14 of handoff 0 | received 0 | KD8, KD15; In handoff 0's brief |
| B21 / Prix final / Acompte | `B21-prix-final-acompte` | Successful deposit |  | | spec only | "À payer au retrait" = P − D (T39) |
| B21 / Minimum non atteint | `B21-minimum-non-atteint` | Minimum missed |  |  | spec only | Handoff 0's D3 (sheet C13): its "doit être remboursé" names a refund before the partner's evidence; the build names the amount to be returned without the refund's words (T47; `docs/design/handoff-0/check.md`) |
| B21 / Annulé par la boutique | `B21-annule-par-la-boutique` | Merchant canceled |  | | spec only |  |

### B22 · Reservations (Réservations)

ux §25, §15 · app lane · Stage 2. The spec's variants: Ordinary total, hold expiry, price changed, canceled, out of stock.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B22 / À retirer | `B22-a-retirer` | Ordinary total |  |  | requested 3 | In handoff 3's brief (part 1) |
| B22 / Mes réservations | `B22-mes-reservations` | Moi's reservations: À retirer apart from the history (ux §15) |  |  | requested 3 | Stage 2 (`docs/plans/stage-2-app.md`); In handoff 3's brief (part 1) |
| B22 / Réservation expirée | `B22-reservation-expiree` | Hold expiry |  |  | requested 3 | In handoff 3's brief (part 1) |
| B22 / Prix modifié | `B22-prix-modifie` | Price changed |  |  | requested 3 | Fresh review (T27); In handoff 3's brief (part 1) |
| B22 / Annulée | `B22-annulee` | Canceled |  |  | requested 3 | In handoff 3's brief (part 1) |
| B22 / Rupture de stock | `B22-rupture-de-stock` | Out of stock |  |  | requested 3 | "La taille M vient d'être réservée." (T24); In handoff 3's brief (part 1) |
| B22 / Boutique suspendue | `B22-boutique-suspendue` | A reservation whose branch was suspended after it was made: history and support kept, a way on (spec A14) |  |  | requested 3 | Stage 2; the api lane's FQ46; In handoff 3's brief (part 1) |

### B23 · Pickup (Retrait)

ux §25, §08 · app lane · Stage 2. The spec's variants: Ready, expired, already redeemed, zero balance, disputed.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B23 / Prêt à retirer | `B23-pret-a-retirer` | Ready (render) | `ux-v1/B23-pret-a-retirer.png` |  | requested 3 | In handoff 3's brief (part 1), with its 320 and 200 % frames |
| B23 / Expiré | `B23-expire` | Expired |  |  | requested 3 | In handoff 3's brief (part 1) |
| B23 / Déjà remis | `B23-deja-remis` | Already redeemed |  |  | requested 3 | In handoff 3's brief (part 1) |
| B23 / Rien à payer | `B23-rien-a-payer` | Zero balance |  |  | spec only | Prepaid: 0 F, refund tracked apart (T25); Stage 6: needs paid campaigns, so not in handoff 3 |
| B23 / Contesté | `B23-conteste` | Disputed |  |  | requested 3 | In handoff 3's brief (part 1) |
| B23 / Hors connexion | `B23-hors-connexion` | B23 without a connection: the reservation as last refreshed, the code not shown (FQ50) |  |  | requested 3 | Stage 2; FQ50's default: a code already on screen stays while B23 is open, never saved (T13); In handoff 3's brief (part 1) |

### B24 · Receipt and review (Reçu)

ux §25, §15 · app lane · Stage 2. The spec's variants: Counter payment, prepaid, partial return, already reviewed.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B24 / Payé en boutique | `B24-paye-en-boutique` | Counter payment |  |  | requested 3 | In handoff 3's brief (part 1) |
| B24 / Prépayé | `B24-prepaye` | Prepaid |  |  | spec only | Stage 6: needs paid campaigns, so not in handoff 3 |
| B24 / Remboursement partiel | `B24-remboursement-partiel` | Partial return |  |  | spec only | Stage 6: needs paid campaigns, so not in handoff 3 |
| B24 / Avis déjà donné | `B24-avis-deja-donne` | Already reviewed |  |  | requested 3 | One review per purchase; In handoff 3's brief (part 1) |

### B25 · Alerts (Alertes)

ux §25, §15 · app lane · Stage 3. The spec's variants: Target hit, conditional tier, paused, expired, deleted.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B25 / Prix cible atteint | `B25-prix-cible-atteint` | Target hit |  | | spec only | "Ton prix cible est atteint" |
| B25 / Prix possible si le palier est atteint | `B25-prix-possible-si-le-palier-est-atteint` | Conditional tier |  | | spec only | Stage 6 (T28) |
| B25 / En pause | `B25-en-pause` | Paused |  | | spec only |  |
| B25 / Expirée | `B25-expiree` | Expired |  | | spec only |  |
| B25 / Supprimée | `B25-supprimee` | Deleted |  | | spec only |  |

### B26 · Favorites (Favoris)

ux §25, §15 · app lane · Stage 3. The spec's variants: Saved/removed, expired, unavailable branch.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B26 / Enregistré | `B26-enregistre` | Saved |  | | spec only |  |
| B26 / Retiré | `B26-retire` | Removed |  | | spec only | Undo |
| B26 / Expiré | `B26-expire` | Expired |  | | spec only |  |
| B26 / Boutique indisponible | `B26-boutique-indisponible` | Unavailable branch |  | | spec only |  |

### B27 · Savings (Économies)

ux §25, §15 · app lane · Stage 3. The spec's variants: No evidence, completed purchase, amended or refunded.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B27 / Sans référence | `B27-sans-reference` | No evidence |  | | spec only | Left out of the total (T45) |
| B27 / Achat terminé | `B27-achat-termine` | Completed purchase |  | | spec only |  |
| B27 / Corrigée ou remboursée | `B27-corrigee-ou-remboursee` | Amended or refunded |  | | spec only |  |

### B28 · Payments (Paiements)

ux §25, §15 · app lane · Stage 4. The spec's variants: Pending, partial return, confirmed, reversed or overdue.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B28 / En attente | `B28-en-attente` | Pending |  | | spec only |  |
| B28 / Remboursement partiel | `B28-remboursement-partiel` | Partial return |  | | spec only |  |
| B28 / Confirmé | `B28-confirme` | Confirmed |  | | spec only |  |
| B28 / Contre-passé ou en retard | `B28-contre-passe-ou-en-retard` | Reversed or overdue |  | | spec only |  |

### B29 · Profile and settings (Profil)

ux §25, §15 · app lane · Stage 1. The spec's variants: Unsaved changes, deletion impact, recovery required.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B29 / Mes zones | `B29-mes-zones` | Profile, zones, notifications, privacy | | `screens/B29-mes-zones.png`, F16 of handoff 1 | built | Built by `app/st1-home-moi` (`app/(acheteur)/moi/preferences.tsx`, `src/prefs/MyPreferencesFlow.tsx`, `src/screens/MyPreferences.tsx`), inside Moi's own stack so the tab bar stays as F16 draws it: Profil (Prénom, Numéro by its last two digits, "Modifier mon profil" opens the first name's field in the card), Mes zones (the city, the zones, "Modifier mes zones" opens them in the card: `B29-modifier-mes-zones`), the notice "Les changements de zones s’appliquent à tes prochaines recherches." (T17), "Enregistrer mes préférences" (`PATCH /v1/me` then `PUT /v1/me/zones`, each only if changed, `If-Match`; T54), then "Tes préférences sont enregistrées." (new copy). Offline, F20's panel heads it and the save is disabled with the reason (`B29-hors-connexion`). Differences for the next handoff: F16's Notifications and Confidentialité cards are left out until their routes exist (none in the contract; deletion is Stage 8), rather than shown as dead ends (T53) |
| B29 / Modifications non enregistrées | `B29-modifications-non-enregistrees` | Unsaved changes | | `screens/B29-modifications-non-enregistrees.png`, F17 of handoff 1 | built | Built by `app/st1-home-moi` (`src/prefs/leave.ts`, Expo Router's `usePreventRemove`): leaving Mes préférences or a guest's zones with changes (the chevron, Android's Back, iOS's swipe, Moi's tab pressed again) puts F17 over the screen, which stays beneath it unchanged: the changed card with "Modification en cours", "Garder tes modifications ?", one sentence per change (F17's "Tu as ajouté Ouaga 2000 à tes zones habituelles."; new copy for a zone removed, another city and the first name, `src/prefs/words.ts` `changeLines`), "Enregistrer et quitter", "Quitter sans enregistrer", "Continuer à modifier"; Android's Back closes it. Offline, "Enregistrer et quitter" is disabled with the reason. While a save is under way, a leave is held and asks nothing, and Back does nothing. Difference for the next handoff: F17's frame draws no tab bar under the sheet; the app keeps Moi's, as F16 draws it. The sheet is modal for assistive tech, so the changed card beside it isn't read; its sentences say the change. Differences for the next handoff: Moi's tab bar stays under it (F17 draws none) |
| B29 / Suppression du compte | `B29-suppression-du-compte` | Deletion impact |  | | spec only | Stage 8 (spec §32) |
| B29 / Récupération nécessaire | `B29-recuperation-necessaire` | Recovery required | | `screens/B29-recuperation-necessaire.png`, F18 of handoff 1 | built | Built by `app/st1-home-moi` (`src/screens/MyPreferences.tsx` `Recovery`) as a Lab state: the contract has no recovery route and no answer saying an account needs one (spec §32), so nothing in the live app opens it yet; "Récupérer mon compte" is disabled with "La récupération d’accès n’est pas encore ouverte. Contacte l’assistance." above it, as B02 / Numéro perdu; "Contacter l’assistance" is B02 / Numéro perdu's link to the site's help (FQ28), live once a route opens this state |
| B29 / Moi | `B29-moi` | Signed in, Stage 0 |  | `screens/B29-moi.png`, F09 of handoff 2 | built | Built from components by `app/st0-shell`: the number by its last two digits under F16's "Profil", the way into Espace Pro (ux §01) and signing out; the rest of B29 (F16) joins with its stages; for the next handoff; In handoff 2's brief; F09 of handoff 2 received; Built by `app/st1-home-moi` from F09 (`src/screens/Me.tsx`, `app/(acheteur)/moi/index.tsx`): the first name heads the card ("Profil" until there is one), the number by its last two digits, "Mes préférences", the Espace Pro card in handoff 2's words in the same place for every account (Q1), "Me déconnecter". Difference for the next handoff: F09's line "Mes zones · notifications · confidentialité" reads "Mon profil · Mes zones", what Mes préférences holds (T53) |
| B29 / Moi, invité | `B29-moi-invite` | Guest, Stage 0 |  | `screens/B29-moi-invite.png`, F10 of handoff 2 | built | Built from components by `app/st0-shell`: the way to sign in; for the next handoff; In handoff 2's brief; F10 of handoff 2 received; Built by `app/st1-home-moi` from F10: the card, "Continuer avec mon numéro" (sign-in, back to Moi: T19), "Tes zones sur ce téléphone" with the city, the zones, "Choix temporaires de ta visite." and "Modifier mes zones" (`B29-zones-invite`); with none chosen yet, "Aucune zone choisie sur ce téléphone." and "Choisir mes zones" (new copy, built from the components, for the next handoff) |
| B29 / Modifier mes zones | `B29-modifier-mes-zones` | Zones open for changes (Stage 1) | | | built from components | New state, built from components by `app/st1-home-moi`: "Modifier mes zones" opens the city and its zones in Mes zones' card, with B03's components (`src/screens/Places.tsx`: the city's field and list, active cities only; the search; the boxes; the count), and "Modification en cours" while they differ from Mes zones as saved. For the next handoff |
| B29 / Zone archivée | `B29-zone-archivee` | Archived zone (spec §2, A14) | | | built from components | New state, built from components by `app/st1-home-moi`: `GET /v1/me`'s `archived_zones` while another zone is open: Mes zones' card says "{zone} n’est plus proposée." and "Tes autres zones restent enregistrées. Tu peux en choisir une autre." (new copy), with "Modifier mes zones"; the next save drops it (the contract): "Enregistrer mes préférences" sends Mes zones as they stand even with nothing else changed (`PUT /v1/me/zones`), and the notice goes; leaving asks nothing, as the change is Studio's. With no open zone left, the profile is incomplete and B03 opens instead. For the next handoff (T50) |
| B29 / Zones d'invité | `B29-zones-invite` | Guest's temporary zones (spec §2) | | | built from components | New state, built from components by `app/st1-home-moi` (`app/(acheteur)/moi/zones.tsx`, `src/prefs/GuestZonesFlow.tsx`): from Moi, invité, an active city and its open zones, "Ces choix restent sur ce téléphone et servent à ta découverte." and "Enregistrer mes zones", which keeps them on the phone (`mb.guest.v1`, `src/prefs/guest.ts`) and goes back to Moi; nothing is sent. With no active city (as on `dev` until Ouagadougou opens): "Mon Bro n’est pas encore disponible ici." and the save held. For the next handoff |
| B29 / Hors connexion | `B29-hors-connexion` | Offline (T52) | | | built from components | New state, built from components by `app/st1-home-moi`: Mes préférences offline: F20's panel (B04 / Données anciennes) under the title, with the time of the profile's last answer and "Réessayer"; "Enregistrer mes préférences" disabled with "Tu es hors ligne. Vérifie ta connexion pour enregistrer."; "Modifier mes zones" with the lists never read shows B03's offline panel. For the next handoff |

### B30 · Support (Aide)

ux §25, §15 · app lane · Stage 2. The spec's variants: Attach evidence, upload retry, assigned, resolved, appeal.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B30 / Joindre une preuve | `B30-joindre-une-preuve` | Attach evidence |  |  | requested 3 | In handoff 3's brief (part 1) |
| B30 / Envoi à reprendre | `B30-envoi-a-reprendre` | Upload retry |  |  | requested 3 | In handoff 3's brief (part 1) |
| B30 / Pris en charge | `B30-pris-en-charge` | Assigned |  |  | requested 3 | In handoff 3's brief (part 1) |
| B30 / Résolu | `B30-resolu` | Resolved |  |  | requested 3 | In handoff 3's brief (part 1) |
| B30 / Recours | `B30-recours` | Appeal |  |  | requested 3 | In handoff 3's brief (part 1) |

### B31 · Storefront (Boutique)

ux §25, §15 · app lane · Stage 2. The spec's variants: Alternate branch, closed today, inactive or restricted.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B31 / Fiche | `B31-fiche` | Storefront |  |  | requested 3 | In handoff 3's brief (part 1) |
| B31 / Autre succursale | `B31-autre-succursale` | Alternate branch |  |  | requested 3 | Prices and stock refresh; In handoff 3's brief (part 1) |
| B31 / Fermée aujourd'hui | `B31-fermee-aujourd-hui` | Closed today |  |  | requested 3 | In handoff 3's brief (part 1) |
| B31 / Inactive ou restreinte | `B31-inactive-ou-restreinte` | Inactive or restricted |  |  | requested 3 | In handoff 3's brief (part 1) |

### B32 · Plan creation (Créer un plan d'achat)

ux §25, §09 · app lane · Stage 7. The spec's variants: Private preview, invalid desired price, zone snapshot, offline draft.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B32 / Publier | `B32-publier` | Publish review (render) | `ux-v1/B32-publier.png` | | render · differs | KD15 |
| B32 / Aperçu privé | `B32-apercu-prive` | Private preview |  | | spec only |  |
| B32 / Prix souhaité invalide | `B32-prix-souhaite-invalide` | Invalid desired price |  | | spec only |  |
| B32 / Zones du plan | `B32-zones-du-plan` | Zone snapshot |  | | spec only |  |
| B32 / Brouillon hors ligne | `B32-brouillon-hors-ligne` | Offline draft |  | | spec only |  |

### B33 · Buying plan (Plan d'achat)

ux §25, §09, §10 · app lane · Stage 7. The spec's variants: Accepted zones, no overlap, interested, owned, closed.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B33 / Détail | `B33-detail` | Plan detail (render) | `ux-v1/B33-detail.png` | `screens/B33-detail.png`, F15 of handoff 0 | received 0 | KD7; In handoff 0's brief |
| B33 / Zones du plan | `B33-zones-du-plan` | Accepted zones (render) | `ux-v1/B33-zones-du-plan.png` | | render |  |
| B33 / Aucune zone commune | `B33-aucune-zone-commune` | No overlap |  | | spec only |  |
| B33 / Plan rejoint | `B33-plan-rejoint` | Interested |  | | spec only | No charge (T29) |
| B33 / Mon plan | `B33-mon-plan` | Owned |  | | spec only |  |
| B33 / Clôturé | `B33-cloture` | Closed |  | | spec only |  |

### B34 · Proposals (Propositions)

ux §25, §09, §10 · app lane · Stage 7. The spec's variants: Other plan zones, explicit expansion, stale edition, no stock.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B34 / Propositions | `B34-propositions` | Proposals list (render) | `ux-v1/B34-propositions.png` | `screens/B34-propositions.png`, F16 of handoff 0 | received 0 | KD9, KD15; In handoff 0's brief |
| B34 / Hors de tes zones | `B34-hors-de-tes-zones` | Other plan zones (render) | `ux-v1/B34-hors-de-tes-zones.png` | `screens/B34-hors-de-tes-zones.png`, F17 of handoff 0 | received 0 | KD8; In handoff 0's brief |
| B34 / Ajouter une zone | `B34-ajouter-une-zone` | Explicit expansion (render) | `ux-v1/B34-ajouter-une-zone.png` | | render | 19 → 20 of 47 (UX13) |
| B34 / Édition périmée | `B34-edition-perimee` | Stale edition |  | | spec only |  |
| B34 / Plus de stock | `B34-plus-de-stock` | No stock |  | | spec only |  |

### B35 · Mes plans (Mes plans)

ux §25, §09, §10 · app lane · Stage 7. The spec's variants: Membership and receipt separate, empty filter, ended plan.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| B35 / Mes plans | `B35-mes-plans` | Créés · Rejoints · Participations payées (render) | `ux-v1/B35-mes-plans.png` | `screens/B35-mes-plans.png`, F18 of handoff 0 | received 0 | KD10; In handoff 0's brief |
| B35 / Participation payée | `B35-participation-payee` | Membership and receipt separate |  | | spec only |  |
| B35 / Filtre vide | `B35-filtre-vide` | Empty filter |  | | spec only |  |
| B35 / Plan terminé | `B35-plan-termine` | Ended plan |  | | spec only |  |

### M01 · Registration (Inscription)

ux §26, §16 · app lane · Stage 1. The spec's variants: Capture business and first branch. Save incomplete application.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M01 / Entreprise | `M01-entreprise` | Business |  | `screens/M01-entreprise.png`, F21 of handoff 1 | built | Built by `app/st1-pro-setup` from F21 (`app/inscription/index.tsx`, `src/pro/RegisterFlow.tsx` `BusinessFlow`, `src/screens/Register.tsx` `BusinessStep`): the name, the business phone after "+226 · Burkina Faso", the open top-level categories as boxes; "Continuer vers la boutique" keeps step 1 on this phone only (SecureStore `mb.pro.draft.v1`, tagged with the account, deleted at sign-out) and "Enregistrer le dossier" keeps it and returns to Boutique (no merchant exists until step 2, as `createMerchant` takes the first branch); refusals on the fields are new copy (a number in the name: T13) |
| M01 / Première boutique | `M01-premiere-boutique` | First branch |  | `screens/M01-premiere-boutique.png`, F22 of handoff 1 | built | Handoff 1's D3: hours as "08:00"; the build writes FQ29's "8 h" unless the founder says otherwise; Built by `app/st1-pro-setup` from F22 (`app/inscription/boutique.tsx`, `BranchForm`, `BranchStep`): the city and one zone (B03's picker in vous words), the address, the hours; `M01-premiere-boutique-bas` shows the foot. Differences for the next handoff: the hours open an editor in the card (days as boxes, opening and closing times typed as "8 h" or "08:30", "Valider les horaires", "Effacer les horaires"), built from components, one period a day, a branch's split hours kept unless replaced; the photo row reads "À ajouter après l’enregistrement" until slice 5b's uploads; the server's refusals (zone closed meanwhile, a number in a public text, a stale version, the same key replayed) are new copy in sheet 12's panel; Slice 5b (`app/st1-pro-documents`): the photo card is F22's (`src/screens/Attachments.tsx` `PhotoCard`): "Photo choisie, envoyée avec le dossier." with "Remplacer" and "Retirer", none yet with "Ajouter une photo" (gallery) and "Prendre une photo" (camera), a saved branch's "Photo enregistrée."; the photo goes to the signed upload URL, then onto the branch (`photo_upload_ids`). Differences for the next handoff: the card's lines other than F22's, its second action and the camera, built from components |
| M01 / Dossier incomplet | `M01-dossier-incomplet` | Incomplete application saved |  | `screens/M01-dossier-incomplet.png`, F23 of handoff 1 | built | Built by `app/st1-pro-setup` from F23 (`src/screens/Register.tsx` `File`, in Boutique's `src/pro/ShopFlow.tsx`): the rows from `GET /v1/branches/{id}` (business, branch, address, photo, hours), "Compléter mon dossier" while the address or hours are missing (opens step 2 to `PATCH` them with If-Match), else the notice that photos and documents come later (5b). Differences for the next handoff: shown in the Boutique tab with Espace Pro's tab bar, where F23 draws a stand-alone screen; a submission that couldn't be sent says so (new copy); Slice 5b: "Compléter mon dossier" also while the branch has no photo or a document is asked for (step 2 adds them); a row for each document the server asked for ("Pièce d’identité", "Justificatif de la boutique": "À ajouter", see `M01-dossier-incomplet-pieces`); the notice now says only what no form of the app can change yet |
| M01 / Photo refusée | `M01-photo-refusee` | First branch, the photo refused by the server's check | | | built from components | New state, built from F22 by `app/st1-pro-documents`: step 2 again with the place kept, the photo card's error under it ("Ce fichier n’a pas pu être lu : choisissez-en un autre.", announced) and both ways to pick another (new copy). For the next handoff |
| M01 / Pièces demandées | `M01-pieces-demandees` | First branch, documents asked for | | | built from components | New state, built from F22 by `app/st1-pro-documents`: a card for each document the last submission said is missing (`DocumentCard`: its kind only, "Ajouter un document", "Document choisi, envoyé avec le dossier.", "Ajoutez ce document pour soumettre le dossier."), never a file's name or a preview (T14). For the next handoff |
| M01 / Dossier incomplet · pièces | `M01-dossier-incomplet-pieces` | Incomplete application saved, documents asked for | | | built from components | New state, built from F23 by `app/st1-pro-documents`: F23's rows with a row for each document asked for, "À ajouter" (new copy). For the next handoff |

### M02 · Verification (Vérification)

ux §26, §16 · app lane · Stage 1. The spec's variants: Review evidence, resubmit requested items and distinguish general from financial eligibility.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M02 / En examen | `M02-en-examen` | Submitted (spec §18) |  | `screens/M02-en-examen.png`, F24 of handoff 1 | built | Built by `app/st1-pro-setup` from F24 (`src/screens/Verification.tsx`): the status card with the date sent in branch time (read in full), the Plans d’offre card apart (FQ34's "Non évalués"), "Dossier transmis", the links to the file and support |
| M02 / Informations demandées | `M02-informations-demandees` | Needs information |  | `screens/M02-informations-demandees.png`, F25 of handoff 1 | built | Built by `app/st1-pro-setup` from F25: the team's reason, the items asked for in words, and "Les éléments demandés pourront être envoyés depuis l’application prochainement." (new copy) until slice 5b sends them; the Plans d’offre card says the shop's review comes first; Rebuilt from F25 by slice 5b (`app/st1-pro-documents`, `src/pro/ResendFlow.tsx`, `Verification`'s `resend`): "Adresse de retrait" as a field, "Pièce demandée" with each piece and "Ajoutez une photo lisible de la façade.", the photo card ("La photo précédente est conservée dans l’historique.", "Ajouter une photo lisible"), a card for each document asked, "Renvoyer les éléments demandés" in the dock (`M02-informations-demandees-bas` shows the foot); what the app can't send yet stays listed with its line (T53). Differences for the next handoff: F25's "Prendre une photo" and the document cards, built from components |
| M02 / Informations demandées · envoi | `M02-informations-demandees-envoi` | Needs information, the items being sent | | | built from components | New state, built from F25 by `app/st1-pro-documents`: "Envoi…" on the dock's button, the photo chosen ("Photo choisie, envoyée avec les éléments demandés.") and the cards' actions held (new copy). For the next handoff |
| M02 / Approuvée | `M02-approuvee` | Approved |  | `screens/M02-approuvee.png`, F26 of handoff 1 | built | Built by `app/st1-pro-setup` from F26: the activities allowed, the paid note when eligible, "Ouvrir Espace Pro" in the dock |
| M02 / Restreinte | `M02-restreinte` | Restricted |  | `screens/M02-restreinte.png`, F27 of handoff 1 | built | Built by `app/st1-pro-setup` from F27: the reason and the activities still allowed. Difference for the next handoff: F27's "Publications suspendues" reads FQ34's "Suspendus" in the Plans d’offre card |
| M02 / Refusée | `M02-refusee` | Rejected |  | `screens/M02-refusee.png`, F28 of handoff 1 | built | Built by `app/st1-pro-setup` from F28: the reason, the Plans d’offre "Non éligibles" whatever the eligibility says. Difference for the next handoff: F28's decision card and "Demander un réexamen" are left out, as no route exists for a review request (T53) |
| M02 / Plans d'offre en attente | `M02-plans-d-offre-en-attente` | Campaign eligibility pending |  | `screens/M02-plans-d-offre-en-attente.png`, F29 of handoff 1, with `screens/M02-plans-d-offre-en-attente-200.png` (F61) | built | Separate from approval (spec §18); Built by `app/st1-pro-setup` from F29 (`M02-plans-d-offre-en-attente-bas` shows the foot): each check with its own word. Differences for the next handoff: F29's three check values read "En attente" or "Validée" from the eligibility's `missing`; "Voir l’écart de stock" and "Compléter le profil de règlement" are left out (no route in Stage 1, T53); "Créer un Plan d’offre" is disabled with its reason |

### M03 · Mode and branch (Mode et boutique)

ux §26, §16 · app lane · Stage 1. The spec's variants: Switch account context or branch. Resolve unsaved drafts and update active role.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M03 / Changer de boutique | `M03-changer-de-boutique` | Switch branch |  | `screens/M03-changer-de-boutique.png`, F30 of handoff 1 | built | Built by `app/st1-pro-setup` from F30 (`app/pro/boutique/changer.tsx`, `src/screens/Branches.tsx` `SwitchBranch`): each business's branches as one choice each with the role there, "Boutique active" said to a screen reader too; nothing is sent, the choice is kept on this phone (`mb.pro.branch.v1`). Difference for the next handoff: F30's "Vendeur" reads FQ36's "Vente" |
| M03 / Garder le brouillon | `M03-garder-le-brouillon` | Unsaved draft ("Garder le brouillon pour Pissy ?") |  | `screens/M03-garder-le-brouillon.png`, F31 of handoff 1 | built | T20; Built by `app/st1-pro-setup` from F31: asked only when a draft is registered for the active branch (`src/pro/drafts.ts`); no Stage 1 screen registers one yet, so it shows in the Lab and the tests |
| M03 / Rôle actif | `M03-role-actif` | Active role |  | `screens/M03-role-actif.png`, F32 of handoff 1 | built | Built by `app/st1-pro-setup` from F32 (`app/pro/boutique/role.tsx`): the role in FQ36's word, the capabilities from `GET /v1/me/pro` in F32's order (FQ35's five for a manager), settlements refused apart |
| M03 / Accès refusé | `M03-acces-refuse` | The active role lacks the capability (spec §18; T20) |  | `screens/M03-acces-refuse.png`, F11 of handoff 2 | built | Stage 1, `app/st1-pro-setup`; that slice builds it from F11 of handoff 2; handoff 2's D7: "Rôle actif · Caisse" names the role by its function, where handoff 1's F43 and F44 use "Caissière" and "Vendeuse", forms that assume a gender; the build uses a word that doesn't assume a gender for each of spec §18's five roles (T47); Built by `app/st1-pro-setup` from F11 of handoff 2 (`AccessDenied`): stock in the Lab only until the stock screens (slice 6); `app/st1-pro-catalog-stock` shows it in M11's place for a role without `adjust_stock`, as F11's line says ("Le stock peut être consulté et géré par un responsable disposant du droit d’inventaire"), the stock never read |
| M03 / Accès refusé (demandes) | `M03-acces-refuse-demandes` | The active role can't answer requests (spec §18; T20) | | | built from components | New state, built from F11 of handoff 2 by `app/st1-pro-setup`: Demandes for a role without `answer_requests`, "Accès aux demandes refusé" and its line (new copy). For the next handoff |
| M03 / Accès refusé (équipe) | `M03-acces-refuse-equipe` | The active role can't manage the team (spec §18; T20) | | `screens/M03-acces-refuse.png`, F11 of handoff 2 | built from components | New state, built from F11 of handoff 2 by `app/st1-pro-staff`: M21 typed by a role without `manage_staff`, "Accès à l’équipe refusé" and "L’équipe de la boutique est gérée par le propriétaire de l’entreprise." (new copy), without F11's "Pour obtenir ce droit" card (no role but the owner's manages the team, FQ35, so no role change would give it); nothing is read. For the next handoff |

### M04 · Dashboard (Tableau de bord)

ux §26, §16 · app lane · Stage 2. The spec's variants: Show branch work and the three official commercial actions. Respect branch staff permissions.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M04 / Tableau de bord | `M04-tableau-de-bord` | Dashboard (render) | `ux-v1/M04-tableau-de-bord.png` | `screens/M04-tableau-de-bord.png`, F19 of handoff 0 | received 0 | KD11, KD15; In handoff 0's brief |
| M04 / Caissier | `M04-caissier` | A cashier's permitted view |  |  | requested 3 | T20; In handoff 3's brief (part 2) |
| M04 / Rien à traiter | `M04-rien-a-traiter` | No pending work |  | `screens/M04-rien-a-traiter.png`, F12 of handoff 2, with `screens/M04-rien-a-traiter-200.png` (F49 of handoff 2) | built | Built from components by `app/st0-shell`: Espace Pro's Accueil in Stage 0, with "Revenir à mes achats"; for the next handoff; In handoff 2's brief; F12 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; handoff 2's D6: the build takes the frame's line ("Vos retraits, exceptions et demandes sans réponse apparaîtront ici.") in place of `strings/pro.json`'s `homeBody`; F49 of handoff 2 draws it at 200 % with Espace Pro's tab bar in rows of three and two (handoff 2's Q2): `app/st1-frames` builds both, the tab bar and M04; Rebuilt by `app/st1-frames` from F12 and F49: "Tableau de bord", "À traiter", "Rien à traiter pour le moment" with D6's line, "Actions commerciales" with "Répondre aux recherches" (to Demandes); F12's "Créer un Plan d’offre" and "Confirmer mes Prix du Jour" come with Stages 6 and 3, and "Dernière actualisation" once the dashboard reads its queue (Stage 2); "Revenir à mes achats" stays under each Espace Pro tab, as the frames draw no way back to the buyer's side but Android's Back and iOS has none (for the next handoff); the Lab names Maison Awa · Gounghin in the header, the app no branch until M01 and M03 (slice 5); at 200 % Espace Pro's tab bar wraps into three then two (F49); Espace Pro's bar keeps one row with labels shrunk together down to 85 % of their size, then wraps (B04's note); F49 wraps the action card's chevron under its words, and the build keeps it at the card's end; "Voir les demandes individuelles de ma zone." is F12's line in the shop's first person, beside the dashboard's vous: for the next handoff |

### M05 · Demandes (Demandes)

ux §26, §16 · app lane · Stage 2. The spec's variants: Filter routed leads and open request details. Handle stale, expired or already answered leads.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M05 / Liste | `M05-liste` | Routed leads |  |  | requested 3 | No budget, no phone (T8); In handoff 3's brief (part 2); only requests for products the branch registered, each naming the registered product it matched (T65; ai §7.2) |
| M05 / Détail | `M05-detail` | Request detail |  |  | requested 3 | In handoff 3's brief (part 2); the product as the request names it, with its labelled photo, and the branch's matching registration |
| M05 / À reconfirmer | `M05-a-reconfirmer` | Stale |  |  | requested 3 | In handoff 3's brief (part 2) |
| M05 / Expirée | `M05-expiree` | Expired |  |  | requested 3 | In handoff 3's brief (part 2) |
| M05 / Déjà répondu | `M05-deja-repondu` | Already answered |  |  | requested 3 | In handoff 3's brief (part 2) |
| M05 / Demande close | `M05-demande-close` | A lead's neutral end (FQ69) |  |  | requested 3 | New: a lead this branch answered that the buyer closed or that no longer reaches it, the same neutral line and no reason, its offer readable (FQ69; T65's last bullet); a lead it hadn't answered simply leaves the list (T7); In handoff 3's brief (part 2) |
| M05 / Aucune demande | `M05-aucune-demande` | First-use empty (spec §22) |  | `screens/M05-aucune-demande.png`, F13 of handoff 2 | built | Built from components by `app/st0-shell`: Espace Pro's Demandes before routing exists (Stage 2); for the next handoff; In handoff 2's brief; F13 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Rebuilt by `app/st1-frames` from F13: "Demandes", "Aucune demande pour le moment", "Les recherches adressées à cette boutique apparaîtront ici." and the branch (the Lab's Maison Awa · Gounghin); Stage 2's slice 5 adds the way to Mes produits (requests come only for registered products, T65) |

### M06 · Private offer (Offre privée)

ux §26, §16 · app lane · Stage 2. The spec's variants: Compose, preview, edit and reply. Show accepted revision, decline and reconfirmation.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M06 / Rédaction | `M06-redaction` | Compose |  |  | requested 3 | In handoff 3's brief (part 2); started from the branch's matched registration, stock confirmed, the catalog photo labelled apart from actual-item photos (T65, T71, T72; ai §7.2) |
| M06 / Aperçu acheteur | `M06-apercu-acheteur` | Preview |  |  | requested 3 | In handoff 3's brief (part 2); the official photo and the actual-item photos apart, each labelled (T71) |
| M06 / Révision acceptée | `M06-revision-acceptee` | Accepted revision |  |  | requested 3 | In handoff 3's brief (part 2) |
| M06 / Refusée | `M06-refusee` | Decline |  |  | requested 3 | In handoff 3's brief (part 2) |
| M06 / À reconfirmer | `M06-a-reconfirmer` | Reconfirmation |  |  | requested 3 | In handoff 3's brief (part 2) |
| M06 / Conversation | `M06-conversation` | Reply |  |  | requested 3 | In handoff 3's brief (part 2) |
| M06 / Aucune offre | `M06-aucune-offre` | First-use empty (spec §22) |  | `screens/M06-aucune-offre.png`, F14 of handoff 2 | built | Built from components by `app/st0-shell`: Espace Pro's Offres tab before any offer; for the next handoff; In handoff 2's brief; F14 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Rebuilt by `app/st1-frames` from F14: "Offres", "Aucune offre pour le moment", F14's line, the branch, and "Voir les demandes" (to Demandes); `app/st1-pro-catalog-stock` adds "Catalogue partagé" under it, a link to M07 built from F14's (new copy) |

### M07 · Catalog (Catalogue)

ux §26, §16 · app lane · Stage 1. The spec's variants: Search exact reference, assign branch items and propose a missing product. Track review. Since FQ65 (decided 11 December 2026), Mes produits (cat §5, §6): Stage 2's slice 3 rebuilds it (`docs/plans/stage-2-app.md`); Stage 1's five states are redrawn in handoff 3 under the same names, their old frames kept (ADR-021).

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M07 / Recherche | `M07-recherche` | Search exact reference |  | `screens/M07-recherche.png`, F33 of handoff 1 | requested 3 | Built by `app/st1-pro-catalog-stock` from F33 (`src/screens/Catalog.tsx` `CatalogSearch`, `src/pro/CatalogFlow.tsx`): the search sent once the typing settles, at least 2 characters (`searchVariants`); each result's product, brand or grade and pack, the "Marque" and "Conditionnement" rows, the labelled missing-photo state (FQ19), "Choisir cette référence" for a person with `adjust_stock` (it opens M11 / Comptage, or the history of an article already counted), F33's check line, "Je ne trouve pas mon produit". Entered from M06's "Catalogue partagé". `M07-recherche-bas` shows the foot with Mes propositions. Differences for the next handoff: the field's placeholder "Produit, marque ou conditionnement", the 2-character hint, "Déjà dans le stock de cette boutique" on a result already counted, and Mes propositions (each proposal's product and status as an action card), built from components (new copy); redrawn for Mes produits: « Quels produits vendez-vous ? » with checkboxes and the selection's count (cat §5.2); In handoff 3's brief (part 2), with its 200 % frame; slice 3 rebuilds it |
| M07 / Produit proposé | `M07-produit-propose` | Propose a missing product |  | `screens/M07-produit-propose.png`, F34 of handoff 1 | requested 3 | Built by `app/st1-pro-catalog-stock` from F34 (`ProposalForm`, `ProposeFlow`): "Produit", "Marque", "Variante" ("À préciser", F34's error), the photo card ("Photo du produit", purpose `catalog_photo`, the signed upload URL; only for the owner or a role that manages branches, which the server takes a photo from), F34's line, "Enregistrer la proposition" with its key held for every retry (T54), "Garder le brouillon" (kept on the phone for this session and this branch, beyond the launch, T52; M03 asks about it). `M07-produit-propose-bas` shows the foot. Differences for the next handoff, built from components because the contract needs them: "Catégorie" as chips; F34's one "Conditionnement" field as its parts, "Contenant", "Contenance" with "Unité de contenance" (g, kg, ml, l) and "Articles par lot"; the photo card's lines and its camera action; the refusals (a number in a public text, a category closed, the role, the branch gone) (new copy); redrawn for Mes produits: « Ajouter un produit non répertorié » with the consent to register if approved as described (cat §6; FQ54); In handoff 3's brief (part 2); slice 3 rebuilds it |
| M07 / En revue | `M07-en-revue` | Track review |  | `screens/M07-en-revue.png`, F35 of handoff 1 | requested 3 | Built by `app/st1-pro-catalog-stock` from F35 (`ProposalSent`): the status card with the time sent in branch time, the summary (product, line, "Boutique", "Statut"), "Voir ma proposition". F35's "et compléter les informations demandées" is left out: Studio can't ask a proposal for more (FQ33's default), so the line reads "Vous pourrez suivre la réponse ici." (T53); redrawn for Mes produits: pending in Mes produits, bringing no request (FQ54; T64); In handoff 3's brief (part 2); slice 3 rebuilds it |
| M07 / Aucun résultat | `M07-aucun-resultat` | No exact reference found |  | `screens/M07-aucun-resultat.png`, F15 of handoff 2, with `screens/M07-aucun-resultat-320.png` (F50 of handoff 2) | requested 3 | Stage 1, `app/st1-pro-catalog-stock`; with its 320 frame; that slice builds it from F15 and F50 of handoff 2; Built by `app/st1-pro-catalog-stock` from F15 and F50: the panel and "Je ne trouve pas mon produit" as the secondary button, which opens M07 / Produit proposé; shot at 320 points like every state; redrawn for Mes produits: « Mon produit n’est pas dans le catalogue » (cat §5.2); In handoff 3's brief (part 2); slice 3 rebuilds it |
| M07 / Ma proposition | `M07-proposition-refusee` | Track review, Studio's answer |  |  | requested 3 | New state, built from F35's summary by `app/st1-pro-catalog-stock` (`ProposalView`): the proposal as made (category, brand, pack, variant), its status ("En revue" from F35; "Ajoutée au catalogue", "Rattachée à une référence existante", "Refusée" from FQ34's default, as Studio shows them), the reference it became or was matched to, Studio's reason for a refusal, the times sent and answered, "Revenir au catalogue" (new copy). For the next handoff; redrawn for Mes produits: approved and registered once, merged, or refused with a corrected resubmission (cat §6.1, §6.2; FQ54); In handoff 3's brief (part 2); slice 3 rebuilds it |
| M07 / Mes produits | `M07-mes-produits` | Mes produits (cat §5.1, §15) |  |  | requested 3 | New (FQ65): the branch's registered products with their labelled photos, condition, state, and availability set here (available, unknown, unavailable; unavailable opens no demand, T65), filtered; In handoff 3's brief (part 2) |
| M07 / Aucun produit | `M07-aucun-produit` | First-use empty (spec §22) |  |  | requested 3 | New: requests reach the branch only for products it registers (T65); In handoff 3's brief (part 2) |
| M07 / Type de boutique | `M07-type-de-boutique` | Shop type selection (cat §5.2) |  |  | requested 3 | New: « Quel type de boutique avez-vous ? », registering nothing and opening no demand (T65); In handoff 3's brief (part 2) |
| M07 / Variante et état | `M07-variante-et-etat` | Variant and condition (cat §5.1) |  |  | requested 3 | New: availability may stay unknown, no price or stock asked; In handoff 3's brief (part 2) |
| M07 / Vérifier la sélection | `M07-verifier-la-selection` | Selection review (cat §5.2) |  |  | requested 3 | New: « Enregistrer mes produits », nothing preselected; In handoff 3's brief (part 2) |
| M07 / Enregistrement à reprendre | `M07-enregistrement-a-reprendre` | Network failure (cat §5.2) |  |  | requested 3 | New: the selection kept, retried under the same key; only server-confirmed registrations read as registered (T54); In handoff 3's brief (part 2) |
| M07 / Produits enregistrés | `M07-produits-enregistres` | Confirmation (cat §5.2) |  |  | requested 3 | New; In handoff 3's brief (part 2) |
| M07 / Mettre en pause | `M07-mettre-en-pause` | Product pause, bulk re-confirm (cat §5.2, §5.3) |  |  | requested 3 | New: products paused, removed or re-confirmed together (cat §5.1), what stops and what stays confirmed first; In handoff 3's brief (part 2) |
| M07 / Informations demandées | `M07-informations-demandees` | Missing item needs information (cat §6.1) |  |  | requested 3 | New (FQ54): Mon Bro's message and the reply; In handoff 3's brief (part 2) |

### M08 · Price checklist (Confirmer mes prix)

ux §26, §16, §18 · app lane · Stage 3. The spec's variants: Select, update and confirm prices. Treat unavailable variants and per-row conflicts separately.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M08 / Confirmer mes prix | `M08-confirmer-mes-prix` | Two rows confirmed (render) | `ux-v1/M08-confirmer-mes-prix.png` | `screens/M08-confirmer-mes-prix.png`, F20 of handoff 0 | received 0 | KD3; In handoff 0's brief |
| M08 / Indisponible | `M08-indisponible` | Unavailable variant |  | | spec only |  |
| M08 / Confirmation partielle | `M08-confirmation-partielle` | Per-row conflict ("2 prix confirmés. 1 prix reste à vérifier.") |  | | spec only |  |

### M09 · Inquiry response (Réponse à une demande de prix)

ux §26, §16 · app lane · Stage 3. The spec's variants: Reply to named recipient. Publishing a public price requires separate express confirmation.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M09 / Au client | `M09-au-client` | Reply to named recipient |  | | spec only | Default "Répondre à ce client" |
| M09 / Publier aussi en boutique | `M09-publier-aussi-en-boutique` | Separate public confirmation |  | | spec only | T11 |

### M11 · Inventory (Stock)

ux §26, §16 · app lane · Stage 1. The spec's variants: Count branch stock, review allocation history and report discrepancies. Block over-allocation.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M11 / Comptage | `M11-comptage` | Count |  | `screens/M11-comptage.png`, F36 of handoff 1 | built | Handoff 1's D4: "Pool du Plan d'offre" is English; FQ30's default label applies; Built by `app/st1-pro-catalog-stock` from F36 (`src/screens/Stock.tsx` `StockCount`, `src/pro/StockFlow.tsx` `CountFlow`): "Stock enregistré" with the counts read afresh when the count opened ("Alloué au Plan d’offre", FQ30's default), "Quantité physiquement comptée", "Motif du comptage" (the movement's note), F36's line, the branch above "Enregistrer le comptage", sent with the line's version (0 for a new article; VERSION_CONFLICT shows the new counts with the number typed). Differences for the next handoff: a new article's "Nouvel article : aucun stock n’est encore enregistré dans cette boutique." and the refusals, built from components (new copy) |
| M11 / Historique | `M11-historique` | Allocation history |  | `screens/M11-historique.png`, F37 of handoff 1 | built | Handoff 1's D4 (as M11 / Comptage); Built by `app/st1-pro-catalog-stock` from F37 (`StockHistory`, `HistoryFlow`): the article and branch, the four counts, "Mouvements du stock" newest first, "Signaler un écart". `M11-historique-bas` shows the foot. Differences for the next handoff: "Compter le stock" as a button under the counts; each movement's reason ("Comptage initial", "Comptage", "Écart", "Réception", "Vente en boutique", "Fusion de références", from spec §9 and §19), its units (signed for a change), who recorded it and when, and its note as "Motif · …" in place of F37's single "Contrôle" line; F37's "Dans le pool de 30" card is left out until Stage 4's pools give per-pool counts (T53) |
| M11 / Écart | `M11-ecart` | Discrepancy |  | `screens/M11-ecart.png`, F38 of handoff 1 | built | Handoff 1's D4 (as M11 / Comptage); Built by `app/st1-pro-catalog-stock` from F38 (`StockGap`, `GapFlow`): the counts, "Stock réellement présent", the required "Motif", F38's "Vérification nécessaire" only while units are reserved or in a Plan d'offre (never in Stage 1, where it would be untrue), "Enregistrer l’écart" sending the units found missing. Differences for the next handoff: the line "Écart à enregistrer · 3 unités en moins", a count not below stock on hand refused on its field, STOCK_CONFLICT as sheet 12's panel "Stock insuffisant" with the free stock, built from components (new copy) |
| M11 / Allocation refusée | `M11-allocation-refusee` | Over-allocation blocked |  | `screens/M11-allocation-refusee.png`, F39 of handoff 1 | built | A09; Handoff 1's D4 (as M11 / Comptage); Built by `app/st1-pro-catalog-stock` from F39 (`AllocationRefused`) as a Lab state only, until Plans d'offre allocate stock (Stage 6) |
| M11 / Aucun article | `M11-aucun-article` | First-use empty (spec §22) | | `screens/M11-aucun-article.png`, F16 of handoff 2 | built | Stage 1, `app/st1-pro-catalog-stock`; that slice builds it from F16 of handoff 2; Built by `app/st1-pro-catalog-stock` from F16 (`StockList`): the panel with the branch, "Ouvrir le catalogue" (to M07). Entered from Boutique's "Stock de la boutique" (M02 and Rôle actif; a link built from components, new copy) |
| M11 / Stock | `M11-stock` | The branch's articles | | | built from components | New state, built from components by `app/st1-pro-catalog-stock` (`StockList`): each article with "Stock physique · 50 · Stock libre · 15", opening its history, and "Ouvrir le catalogue" (new copy). For the next handoff |
| M11 / Hors connexion | `M11-hors-connexion` | Offline with the last refresh (spec §22) | | | built from components | New state, built from F37 and handoff 1's F20 by `app/st1-pro-catalog-stock`: the history read from the phone with "Hors connexion" and the last refresh, "Compter le stock" and "Signaler un écart" disabled with the reason beside them (T52). For the next handoff |
| M11 / Référence fusionnée | `M11-reference-fusionnee` | A count or a discrepancy on a reference Studio merged meanwhile (spec §19) | | | built from components | New state, built from F36 and sheet 12's panel by `app/st1-stock-merged` (`src/pro/StockFlow.tsx` `successorOf`, `src/screens/Stock.tsx` `Refusal`): STATE_CONFLICT on a merged reference reads `getVariant` along its `merged_into` to the active one, then "Référence fusionnée", "L’équipe Mon Bro a fusionné cette référence avec <label>, où son stock a été reporté. Rien n’a été enregistré." and "Ouvrir la référence qui la remplace" (the list, then that reference's history), the save held; for an article the branch didn't stock yet, the same words without the stock clause; an archived one keeps "Cette référence n’est plus active dans le catalogue." (new copy). For the next handoff: the panel's action may belong in the dock as the next action (ux §02) |

### M12 · Reservations (Réservations)

ux §26, §16 · app lane · Stage 2. The spec's variants: List held/reserved/expired units, release or open pickup. Scope every record to its branch.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M12 / Liste | `M12-liste` | Held, reserved, expired |  |  | requested 3 | In handoff 3's brief (part 2) |
| M12 / Libérée | `M12-liberee` | Released |  |  | requested 3 | Once (T23); In handoff 3's brief (part 2) |

### M13 · Campaign editor (Éditeur de plan d'offre)

ux §26, §17 · app lane · Stage 6. The spec's variants: Enter product, stock, tiers, model, terms and preview. Show invalid thresholds and publish outcome.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M13 / Produit et stock | `M13-produit-et-stock` | M13.1 |  | | spec only |  |
| M13 / Paliers et paiement | `M13-paliers-et-paiement` | M13.2 |  | | spec only |  |
| M13 / Conditions et aperçu | `M13-conditions-et-apercu` | M13.3 |  | | spec only |  |
| M13 / Paliers invalides | `M13-paliers-invalides` | Invalid thresholds |  | | spec only | T31 |
| M13 / Publié | `M13-publie` | Publish outcome |  | | spec only |  |

### M14 · Campaign progress (Progression)

ux §26, §17 · app lane · Stage 6. The spec's variants: Show confirmed, held and available places. Display full and reopened states.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M14 / En cours | `M14-en-cours` | Confirmed, held, available |  | | spec only | 30 allocated, 24 confirmed, 3 held, 3 available |
| M14 / Complet | `M14-complet` | Full |  | | spec only |  |
| M14 / Rouvert | `M14-rouvert` | Reopened |  | | spec only |  |

### M15 · Campaign close (Clôture)

ux §26, §17 · app lane · Stage 6. The spec's variants: Show verification, immutable success/failure result, obligations and exception cases.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M15 / Vérification en cours | `M15-verification-en-cours` | Verification |  | | spec only |  |
| M15 / Réussi | `M15-reussi` | Success |  | | spec only |  |
| M15 / Minimum non atteint | `M15-minimum-non-atteint` | Failure |  |  | spec only | Handoff 0's D3 (sheet C13): its "doit être remboursé" names a refund before the partner's evidence; the build names the amount to be returned without the refund's words (T47; `docs/design/handoff-0/check.md`) |
| M15 / Exceptions | `M15-exceptions` | Exception cases |  | | spec only |  |

### M16 · Fulfillment board (Ventes)

ux §26, §17 · app lane · Stage 2. The spec's variants: Filter ready/collected/disputed orders. Preserve sale and refund as separate states.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M16 / À remettre | `M16-a-remettre` | Ready |  |  | requested 3 | In handoff 3's brief (part 2) |
| M16 / Remis | `M16-remis` | Collected |  |  | requested 3 | In handoff 3's brief (part 2) |
| M16 / Contestés | `M16-contestes` | Disputed |  |  | requested 3 | In handoff 3's brief (part 2) |
| M16 / Aucune vente | `M16-aucune-vente` | First-use empty (spec §22) |  | `screens/M16-aucune-vente.png`, F17 of handoff 2 | built | Built from components by `app/st0-shell`: Espace Pro's Ventes before any reservation; for the next handoff; In handoff 2's brief; F17 of handoff 2 received: Stage 0's build from components stays until `app/st1-frames` rebuilds it from the frame; Rebuilt by `app/st1-frames` from F17: "Ventes", "Aucune vente pour le moment", "Les ventes et les retraits de cette boutique apparaîtront ici." and the branch, under F17's receipt |

### M17 · Pickup (Remise)

ux §26, §17, §18 · app lane · Stage 2. The spec's variants: Validate code and balance, confirm once, return receipt or recover after timeout.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M17 / Retrait / Acquittement | `M17-retrait-acquittement` | Code entered, cash acknowledged (render) | `ux-v1/M17-retrait-acquittement.png` | `screens/M17-retrait-acquittement.png`, F21 of handoff 0 | received 0 | In handoff 0's brief; its 200 % frame in handoff 3's brief (part 2) |
| M17 / Retrait / Code invalide | `M17-retrait-code-invalide` | Wrong code |  |  | requested 3 | Reveals nothing (T25); In handoff 3's brief (part 2) |
| M17 / Retrait / Mauvaise boutique | `M17-retrait-mauvaise-boutique` | Wrong branch |  |  | requested 3 | In handoff 3's brief (part 2) |
| M17 / Retrait / Déjà remis | `M17-retrait-deja-remis` | Already redeemed (ux §29's own example) |  |  | requested 3 | Returns the receipt; In handoff 3's brief (part 2) |
| M17 / Retrait / Remise non confirmée | `M17-retrait-remise-non-confirmee` | Recover after timeout |  |  | requested 3 | "Remise non confirmée. Vérifiez la vente avant de recommencer."; In handoff 3's brief (part 2) |
| M17 / Retrait / Prépayé | `M17-retrait-prepaye` | Fully prepaid, 0 F to collect |  |  | spec only | Stage 6: needs paid campaigns, so not in handoff 3 |

### M18 · Finances (Finances)

ux §26, §17 · app lane · Stage 4. The spec's variants: Separate partner funds, refundable amounts, conditional proceeds and settled payouts.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M18 / Vue d'ensemble | `M18-vue-d-ensemble` | Partner funds and payouts |  | | spec only | "Fonds confirmés auprès du prestataire" apart from "Montant réglé" |
| M18 / Bloqué | `M18-bloque` | Disputed sum held |  | | spec only | T42 |

### M19 · Support and appeals (Dossiers)

ux §26, §17 · app lane · Stage 4. The spec's variants: Open a case against the order or restriction, upload evidence and review outcome.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M19 / Nouveau dossier | `M19-nouveau-dossier` | Open a case |  | | spec only |  |
| M19 / Preuves | `M19-preuves` | Upload evidence |  | | spec only |  |
| M19 / Décision | `M19-decision` | Review outcome |  | | spec only |  |
| M19 / Recours | `M19-recours` | Appeal |  | | spec only |  |

### M20 · Storefront and branches (Boutique et succursales)

ux §26, §16 · app lane · Stage 1. The spec's variants: Edit profile, hours, address and branch details. Preview public display.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M20 / Fiche | `M20-fiche` | Profile and address |  | `screens/M20-fiche.png`, F40 of handoff 1 | built | Built by `app/st1-pro-storefront` from F40 (`src/screens/Storefront.tsx` `StorefrontFiche`, `src/pro/StorefrontFlow.tsx` `FicheFlow`): "Nom commercial" (the branch's name), "Ville et zone" read only (the contract's `BranchChange` has no zone), "Adresse physique", "Modifier les horaires", "Aperçu public", "Enregistrer la fiche" sending only the changed fields with the branch's version (`updateBranch`); for a person with `manage_branches` (FQ35), entered from Boutique's "Fiche de la boutique" (M02 and Rôle actif; a link built from components, new copy). Differences for the next handoff: F40's "Téléphone de la boutique" is left out (a branch has no number in the contract, and the business's number is never public, T9); the demo notes ("Remplacez cette adresse de démonstration avant publication.", "Numéro fictif de démonstration.") are the frame's fixture notes, not shown; a number typed in the name or address is refused on its field ("Ce texte sera public : retirez le numéro de téléphone.", the server's rule); VERSION_CONFLICT shows what's saved with the typed changes and "La fiche a changé entre-temps…" |
| M20 / Horaires | `M20-horaires` | Hours |  | `screens/M20-horaires.png`, F41 of handoff 1 | built | Handoff 1's D3 (as M01 / Première boutique); Built by `app/st1-pro-storefront` from F41 (`StorefrontHours`, `HoursFlow`, `src/pro/hours.ts`): one card per run of days with the same periods ("Lundi à samedi", "Dimanche"), "Ouverture" and "Fermeture", "Fermé", "Ajouter un créneau" (at most two a day, the contract's `OpeningHours`), F41's notice, "Enregistrer les horaires" (`updateBranch` with `hours` only). Differences for the next handoff: "Régler chaque jour" splits a card into its days, "Retirer ce créneau" removes the second period, and each field's spoken label names its days (T51); "Horaires de démonstration." is the frame's fixture note, not shown; a time typed wrong, out of order or overlapping is refused on its field, the first one focused; after a conflict the days changed keep what was typed and the others show the server's, with "Les horaires ont changé entre-temps…" (new copy) |
| M20 / Aperçu public | `M20-apercu-public` | Preview public display |  | `screens/M20-apercu-public.png`, F42 of handoff 1 | built | Handoff 1's D3 (as M01 / Première boutique); Built by `app/st1-pro-storefront` from F42 (`StorefrontPreview`, `PreviewFlow`, `src/api/storefront.ts` `ownPreview`): only the public projection from `getStorefrontPreview` (T9), kept in memory: the badge, the name, "<zone> · <city>", the standing card, "Adresse", "Horaires", the categories by name, "Aucun Plan d’offre actif", "Revenir à la fiche". Differences for the next handoff: before publication the standing card reads "Fiche pas encore publiée", "Les acheteurs verront cette fiche une fois la boutique vérifiée par l’équipe Mon Bro." where F42 draws "Boutique vérifiée" under its unpublished badge (FQ42; new copy); times read "8 h–18 h" (T48) where F42 has "08:00–18:00"; once the fiche is public the badge reads "Aperçu · fiche publiée" (new copy); the storefront's photos aren't shown until their public derivatives (Stage 2), and F42 draws none |
| M20 / Aucune boutique | `M20-aucune-boutique` | First-use empty (spec §22) |  | `screens/M20-aucune-boutique.png`, F18 of handoff 2 | built | Built from components by `app/st0-shell`: Espace Pro's Boutique before M01's onboarding (Stage 1); for the next handoff; In handoff 2's brief; F18 of handoff 2 received: Stage 0's build from components stays until `app/st1-pro-setup` rebuilds it from the frame; handoff 2's D3: the frame names a business while asking to start with one; the build words it by state (no business: M01 / Entreprise; a business without a branch: M01 / Première boutique); Built by `app/st1-pro-setup` from F18 of handoff 2 (`ProNoShop`), by state as D3 says: a business without a branch, "Ajouter ma première boutique" for the owner; anyone else is told no branch is theirs, with no action (new copy) |
| M20 / Aucune entreprise | `M20-aucune-entreprise` | First-use empty, no business (handoff 2's D3) | | | built from components | New state, built from F18 of handoff 2 by `app/st1-pro-setup`: "Aucune entreprise" in the header, "Aucune entreprise créée", "Commencer l’inscription" to M01 / Entreprise (new copy). For the next handoff |
| M20 / Entreprise sur ce téléphone | `M20-entreprise-sur-ce-telephone` | Step 1 kept on this phone, no merchant yet | | | built from components | New state, built from F18 of handoff 2 by `app/st1-pro-setup`: the business kept from step 1, "Reprendre l’inscription" to M01 / Première boutique (new copy). For the next handoff |
| M20 / Fiche hors connexion | `M20-fiche-hors-connexion` | Offline with the last refresh (spec §22) | | | built from components | New state, built from F40 and handoff 1's F20 by `app/st1-pro-storefront`: the fiche as last read with "Hors connexion" and the time of that answer, "Enregistrer la fiche" held with the reason beside it (T52). For the next handoff |
| M20 / Aperçu restreint | `M20-apercu-restreint` | Preview of a restricted branch | | | built from components | New state, built from F42 by `app/st1-pro-storefront`: the standing card with FQ42's default for a restricted branch ("Boutique vérifiée", "Certaines activités de la boutique sont restreintes par l’équipe Mon Bro.") and the badge "Aperçu · fiche publiée" (new copy). For the next handoff |
| M20 / Ajouter une boutique | `M20-ajouter-une-boutique` | Add a branch | | `screens/M01-premiere-boutique.png`, F22 of handoff 1 | built from components | New state, built from F22 by `app/st1-pro-storefront` (`src/screens/Register.tsx` `BranchStep` with `further`, `src/pro/RegisterFlow.tsx` `AddBranchFlow`): the owner's form for a further branch of the business: "Nom commercial" (F40's label, starting from the business's name), the zone, the address, the hours and the photo, "Ajouter une boutique" in the header and one button "Ajouter la boutique" (`createBranch` under one key; new copy); then Boutique opens on the new branch. Entered from Boutique's "Ajouter une boutique" (owner only). For the next handoff |
| M20 / Invitation en attente | `M20-invitation-en-attente` | An invitation waiting for someone with no business (spec §18) | | | built from components | New state, built from F18 of handoff 2 and F12's action cards by `app/st1-pro-staff`: above "Aucune entreprise créée", a card "Une boutique vous invite · Maison Awa · Gounghin" for each invitation, opening M21 / Invitation reçue; the registration stays offered (no decline operation, FQ43). The same card shows beside Rôle actif and M02 for someone already in Espace Pro. For the next handoff |

### M21 · Staff (Équipe)

ux §26, §16 · app lane · Stage 1. The spec's variants: Invite, scope, revoke and show effective capabilities for each branch.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M21 / Inviter | `M21-inviter` | Invite | | `screens/M21-inviter.png`, F43 of handoff 1 | built | Handoff 2's D7: the build names each of spec §18's five roles with a word that doesn't assume a gender, as F11 and F20's "Caisse" does, not handoff 1's "Caissière" and "Vendeuse" (T47); Built by `app/st1-pro-staff` from F43 (`src/screens/Staff.tsx` `StaffInvite`, `src/pro/StaffFlow.tsx` `InviteFlow`): "Numéro" (B02's field and check), "Boutique accordée" (the active branch, or a choice among the owner's branches, the active one first), "Rôle" with the four invitable roles, each with its line (new copy from spec §18 and FQ35's default: "Peut répondre aux recherches et confirmer les Prix du Jour de la boutique." for Vente, and so on), "Envoyer l’invitation" (`inviteStaff`, one key for every retry, T54). Differences for the next handoff: F43's "Prénom" is left out (the contract's `StaffGrantCreate` has no name: a member's name arrives once they accept, T21) and "Numéro fictif de démonstration." is the frame's sample; each role's line shows under its choice, where F43 shows the chosen one's |
| M21 / Droits par boutique | `M21-droits-par-boutique` | Effective capabilities | | `screens/M21-droits-par-boutique.png`, F44 of handoff 1 | built | Handoff 2's D7: the build names each of spec §18's five roles with a word that doesn't assume a gender, as F11 and F20's "Caisse" does, not handoff 1's "Caissière" and "Vendeuse" (T47); Built by `app/st1-pro-staff` from F44 (`StaffMember`, `MemberFlow`): "Droits effectifs de <name>" (the name once accepted, else "+226 •• •• •• 27", read as "Numéro finissant par 27"), the grant's branch and role, "Activités autorisées" as the server gives them, "Droits non accordés" (the contract's other capabilities), F44's notice, "Retirer cet accès" (not on the owner's own grant); an invited grant adds "Invitation en attente" and that its rights take effect once accepted (new copy). Differences for the next handoff: "Activités autorisées" where F44 says "Vos activités autorisées" (the owner reads it, not the member); "Modifier les droits" left out (no operation: revoke, then invite again); "1 boutique autorisée" left out (a count across a person's grants, which the contract can't give); handoff 2's D5: `confirm_pickups` reads as F20's three lines (a line under FQ34) |
| M21 / Accès retiré | `M21-acces-retire` | Revoke | | `screens/M21-acces-retire.png`, F45 of handoff 1 | built | Built by `app/st1-pro-staff` from F45 (`StaffRevoked`, after `revokeStaffGrant`): "Accès de <name> retiré", its line, "Retrait · 9 décembre à 8 h" in branch time (T48, where F45 draws "09:05"), "Portée du retrait", F45's notice, "Revenir à l’équipe" |
| M21 / Seul membre | `M21-seul-membre` | First-use empty, the owner alone (spec §22) | | `screens/M21-seul-membre.png`, F19 of handoff 2 | built | Stage 1, `app/st1-pro-storefront-staff`; that slice builds it from F19 of handoff 2; Built by `app/st1-pro-staff` from F19 (`StaffTeam`, `TeamFlow`): "Équipe de la boutique", the owner's card (their name, "Propriétaire", "Maison Awa · Gounghin"), F19's two lines ("Seul membre de cette boutique." in the owner's card, the invitation line under it, as the frame; the shots of `c0e1aaf` had them in a card of their own, fixed after), "Inviter"; entered from Boutique's "Équipe de la boutique" with `manage_staff` (the owner's) at the active branch; the team is kept in memory only (other people's names and digits) |
| M21 / Invitation reçue | `M21-invitation-recue` | Accepting an invitation, signed in with the invited number (spec §18) |  | `screens/M21-invitation-recue.png`, F20 of handoff 2 | built | Stage 1, `app/st1-pro-storefront-staff` (`acceptStaffGrant`); that slice builds it from F20 of handoff 2; handoff 2's D5: the cashier's three activities are F20's words, which FQ34 doesn't name; the app uses them unless the web lane shows them too; handoff 2's D7: "Rôle · Caisse", a word that doesn't assume a gender, as the build uses for each role (T47); Built by `app/st1-pro-staff` from F20 (`StaffInvitation`, `InvitationFlow`): the business, the zone, "Invitation à accepter", "Accès proposé" (Rôle, Boutique, Fin de l’accès: "Sans date de fin" or the end in branch time), "Vos activités autorisées" from the invitation's `capabilities` (the api lane adds the field in its slice 7; until then the role alone), "Numéro de l’invitation vérifié · +226 •• •• •• 27" (the account's own last digits), F20's notice, "Accepter" (`acceptStaffGrant`; the branch then becomes the active one), "Revenir à Moi"; opened from Boutique's invitation card (M20 / Invitation en attente, or beside the role or the verification). Differences for the next handoff: the header is the person's own active branch ("Aucune entreprise" before any, T20), where F20 draws the inviting business; the zone alone under the business (the contract's `BranchRef` has no city) |
| M21 / Équipe | `M21-equipe` | The team with members (spec §18) | | | built from components | New state, built from F19 by `app/st1-pro-staff`: after the owner's card, a card for each grant at the active branch that is active or invited (the server's order), with the name or the number's last two digits, the role, and "Invitation en attente" for one not yet accepted (new copy); a card opens M21 / Droits par boutique. Revoked and expired grants stay out of the team. For the next handoff |
| M21 / Invitation enregistrée | `M21-invitation-enregistree` | After an invitation (spec §18) | | | built from components | New state, built from F43 and handoff 1's F26 by `app/st1-pro-staff`: "Invitation enregistrée", "Elle attend dans Espace Pro la personne qui se connecte avec le numéro +226 •• •• •• 27. Aucun message n’est envoyé à ce numéro." (the contract's `inviteStaff` sends none), Rôle and Boutique, "Revenir à l’équipe" (new copy). For the next handoff |
| M21 / Retirer l’accès | `M21-retirer-l-acces` | The question before a revocation (spec §18) | | | built from components | New state, built from F44 and F45 by `app/st1-pro-staff`: "Retirer l’accès de Salif ?", "Salif ne pourra plus agir pour Maison Awa à Gounghin.", F45's notice, "Retirer l’accès" and "Annuler" (new copy). For the next handoff |
| M21 / Droits · accès retiré | `M21-droits-acces-retire` | A member's rights once the grant ended (spec §18) | | | built from components | New state, built from F44 and F45 by `app/st1-pro-staff` after its review: F44 for a revoked grant (a link, or the team read after the revocation) shows "Accès retiré" with "Retrait · <date>" in place of the rights; an expired one "Accès expiré" with "Fin · <date>", and an invitation never accepted "Invitation retirée" (new copy). No rights listed, no revoke. For the next handoff |
| M21 / Invitation retirée | `M21-invitation-retiree` | F45 for an invitation never accepted (spec §18) | | | built from components | New state, built from F45 by `app/st1-pro-staff` after its review: "Invitation retirée", "Invitation de +226 •• •• •• 05 retirée", "+226 •• •• •• 05 ne peut plus l’accepter pour Maison Awa à Gounghin.", the time, no history notice (the person never had access); its question is "Retirer l’invitation de … ?" and F44's button "Retirer cette invitation" (new copy). For the next handoff |

### M22 · Pro (Pro)

ux §26, §16 · app lane · Stage 8. The spec's variants: Show entitlements, effective date, billing status and downgrade effects. Preserve active obligations.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M22 / Droits | `M22-droits` | Entitlements |  | | spec only | No paid Pro in the pilot (FQ10) |
| M22 / Rétrogradation | `M22-retrogradation` | Downgrade effects |  | | spec only |  |

### M23 · Respond to a buying plan (Répondre à un plan)

ux §26, §10, §16 · app lane · Stage 7. The spec's variants: See unique buyers and overlapping zone counts. Select a branch, create a linked Plan d'offre through M13 and track the response.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| M23 / Répondre | `M23-repondre` | Respond (render) | `ux-v1/M23-repondre.png` | | render · differs | KD15 |
| M23 / Demande par zone | `M23-demande-par-zone` | Zone counts (render) | `ux-v1/M23-demande-par-zone.png` | | render · differs | KD15; Aggregates only (T12) |
| M23 / Proposition publiée | `M23-proposition-publiee` | Track the response |  | | spec only |  |

### S01 · Overview and geography (Vue d'ensemble)

ux §27, §19 · web lane · Stage 1. The spec's variants: Activate/deactivate localities or features after previewing affected branches and opportunities.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S01 / Connexion | `S01-connexion` | Authenticated operator access, with a second factor (ux §27; spec §32) | | `screens/S01-connexion.png`, F46 of handoff 1, with `screens/S01-connexion-320.png` (F51 of handoff 2) and `screens/S01-connexion-200.png` (F52 of handoff 2) | built | Stage 0, `web/st0-shells`, then `web/st0-studio-frames` (`apps/studio/app/connexion/`): F46's forest panel with the three steps, then each step's cards: the number; the SMS code; the verified number's card and the authenticator's code (F46), or the enrolment's key; one code input over six cells that takes a pasted code. Differences (`docs/plans/stage-0-web-studio-frames.md`, D5): the digits show, not F46's dots; the tries left follow F46's wrong-code line; "Besoin d’aide pour votre second facteur ?" opens a short answer in place, since no recovery page exists. F46 draws the third step at 1280 points only: the other steps are the four rows below, and every narrow and 200 % layout is built from F46's pattern, for the next handoff to draw; its 320 and 200 % frames in handoff 2's brief; F51 and F52 of handoff 2 draw it at 320 points and 200 % text: the web lane checks its narrow and 200 % layouts against them; handoff 2's D1 and D2 apply to both (no operator before sign-in; "Code affiché fictif · démonstration." is the mockup's caption, not copy) |
| S01 / Bureau | `S01-bureau` | Overview | | `screens/S01-bureau.png`, F47 of handoff 1, with `screens/S01-bureau-320.png` (F53 of handoff 2) and `screens/S01-bureau-200.png` (F54 of handoff 2) | built | Stage 0, `web/st0-shells`, then `web/st0-studio-frames` (`apps/studio/app/(studio)/`): F47's rail with its pictograms (the unbuilt destinations under "Pas encore disponibles"), "Founder Studio · Marchés", "Démonstration" on the mock ("Environnement dev" since `web/st1-studio-verification`), one tile per queue, the market's counts, the roles; loading, access refused, the API not answering, the narrow "Menu". Differences, each waiting on Stage 1's contract: no "Demandes de récupération" tile, no case under a tile, no "À traiter en priorité" table, no paid-joins panel; the roles under the title, since no operator name exists; "Se déconnecter" at the rail's foot, which F47 leaves out. "Le marché" gives the counts in place of F47's market panel until Stage 1's geography (F48, F49). The narrow and 200 % layouts are built from F47's pattern and handoff 0's "13b" bar, for the next handoff to draw. A session the overview refuses (401, or 403 with no Studio role left) is signed out, and the sign-in says why (`S01 / Connexion / Accès refusé`, `S01-connexion-acces-refuse` below, its smoke-test snapshot renamed from `S01-connexion-motif-refus` by the web lane's `web/st1-studio-geography`); its 320 and 200 % frames in handoff 2's brief. Stage 1, the web lane's `web/st1-studio-geography`: Géographie under Marchés in the rail for the roles that open it (Administration, Support), and "Gérer les zones" under "Le marché", both leading to S01 / Localités et zones; F53 and F54 of handoff 2 draw it at 320 points and 200 % text: the web lane checks its narrow and 200 % layouts against them. The web lane's `web/st1-studio-verification`: "Environnement dev" in place of "Démonstration", from the overview's `environment`, and no badge on `prod` (handoff 2's D2); Boutiques in the rail for Administration and Support, out of "Pas encore disponibles"; "Examiner les dossiers" on the verifications tile when dossiers wait. The web lane's `web/st1-studio-controls` (snapshot `S01-bureau-participations`): for administrators, F47's paid-joins panel from S14's switches ("Participations payantes simulées désactivées" with the simulated partner on `dev`; "Participations payantes désactivées" and "Les environnements hors dev restent fermés aux participations payantes." elsewhere) and "Voir les interrupteurs"; none when the switches can't be read; Paramètres in the rail for administrators, with Interrupteurs and Accès de l’équipe under it, out of "Pas encore disponibles" |
| S01 / Connexion / Numéro | `S01-connexion-numero` | The first step: the phone number (ux §27; spec §32) |  | `screens/S01-connexion-numero.png`, F21 of handoff 2 | received 2 | Web lane, `web/st0-studio-frames`: F46's panel and head with the number's card, from F46's field and button. For the next handoff; In handoff 2's brief; F21 of handoff 2 received, for the web lane to rebuild from; handoff 2's D1: the build names no operator before sign-in; handoff 2's D2: the frame's caption is the mockup's, not copy |
| S01 / Connexion / Code | `S01-connexion-code` | The second step: the SMS code, its masked destination and the resend's wait (ux §27; spec §32) |  | `screens/S01-connexion-code.png`, F22 of handoff 2 | received 2 | Web lane, `web/st0-studio-frames`: F46's code cells, and the waiting resend as handoff 1's F07 draws it (dashed, with its clock). For the next handoff; In handoff 2's brief; F22 of handoff 2 received, for the web lane to rebuild from; handoff 2's D1: the build names no operator before sign-in; handoff 2's D2: the frame's caption is the mockup's, not copy |
| S01 / Connexion / Enrôlement | `S01-connexion-enrolement` | The enrolment: the authenticator's key, shown once (spec §32; T21) |  | `screens/S01-connexion-enrolement.png`, F23 of handoff 2 | received 2 | Web lane, `web/st0-studio-frames`: F46's third step with the key on cream inside its card (the QR code, the key in groups of four, its time limit). For the next handoff; In handoff 2's brief; F23 of handoff 2 received, for the web lane to rebuild from; handoff 2's D1: the build names no operator before sign-in; handoff 2's D2: the frame's caption is the mockup's, not copy |
| S01 / Connexion / Compte bloqué | `S01-connexion-compte-bloque` | Too many wrong second-factor codes: only an administrator unlocks the account (spec §32; T21) |  | `screens/S01-connexion-compte-bloque.png`, F24 of handoff 2 | received 2 | Web lane, `web/st0-studio-frames`: F46's third step with the message, the cells dashed as handoff 1's inactive digits, the button disabled. For the next handoff; In handoff 2's brief; F24 of handoff 2 received, for the web lane to rebuild from; handoff 2's D1: the build names no operator before sign-in |
| S01 / Connexion / Accès refusé | `S01-connexion-acces-refuse` | A number with no Studio role: no account, no session (spec §32) |  | `screens/S01-connexion-acces-refuse.png`, F25 of handoff 2 | received 2 | Web lane, `web/st0-studio-frames`: F46's first step with "Ce compte n’a pas accès à Founder Studio." (`apps/studio/strings/studio.json`, `notStaff`); its smoke-test snapshot renamed from `S01-connexion-motif-refus` by the web lane's `web/st1-studio-geography`; In handoff 2's brief; F25 of handoff 2 received, for the web lane to rebuild from; handoff 2's D1: the build names no operator before sign-in; handoff 2's D2: the frame's caption is the mockup's, not copy |
| S01 / Activer une zone | `S01-activer-une-zone` | Activate, after a preview | | `screens/S01-activer-une-zone.png`, F48 of handoff 1 | built | Stage 1, the web lane's `web/st1-studio-geography` (`apps/studio/app/(studio)/geographie/flow.tsx`, `PreviewView`): opened from the zone's "Activer <zone>" in S01 / Localités et zones' "Changement" column. F48's branch rows (each branch by name and zone, "Et N autres boutiques") in handoff 2's preview layout (F27: "Revoir le changement", "Prise d’effet · À la confirmation", "Motif de la décision", the confirm button). F48's "Accès à la décision" card, from the viewer's roles ("Administration · autorisation accordée"; its last line without "et les pièces examinées", which a geography change has none of). Differences: F48's "Plan d'achat" and "Participants acceptant cette zone" rows left out, since the contract's `impact` has none (buying plans come in a later stage); handoff 2's words where F48's differ ("Aperçu du périmètre", "Revoir le changement", "État de la zone · Inactive → Active", "Prise d’effet · À la confirmation" for "Activation immédiate après validation.", "Activer la zone" on the button); the rows "Boutiques concernées", "Acheteurs concernés" and "Demandes ouvertes concernées" from the contract's `impact`; the time the preview stays valid ("Aperçu valable encore 30 min"), counted from the server's time (T1). The 390, 320 and 200 % layouts are built from the components |
| S01 / Désactiver | `S01-desactiver` | Deactivate, after a preview | | `screens/S01-desactiver.png`, F49 of handoff 1 | built | Stage 1, the web lane's `web/st1-studio-geography`, as S01 / Activer une zone: F49's branch rows and its warning ("Nouvelles activités arrêtées dans cette zone", in handoff 2's warning card from F28), with the replacement line when the zone is archived. Same differences as S01 / Activer une zone. The 390, 320 and 200 % layouts are built from the components |
| S01 / Localités et zones | `S01-localites-et-zones` | Every locality and its zones, with their status and branches (spec §02) | | `screens/S01-localites-et-zones.png`, F26 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-geography` (`apps/studio/app/(studio)/geographie/page.tsx`, `flow.tsx` `ListView`): each locality's card and its zones' table, "Gérer la localité" opening the locality's one change, for the roles that may make it. Differences: a "Changement" column for administrators, each zone's change (F26 draws none; F48 and F49 need a way in); "Gérer la localité" names its locality for assistive technology ("Gérer la localité Ouagadougou"); "Consulter l’historique" once, under the last locality; no geography version (the plan's list names it; F26 shows none); Support sees the list without its changes, with a notice; when the overview can't give the roles, the changes are offered and the API decides; the loading, unavailable and empty states, and the 390, 320 and 200 % layouts (the table stacks, each value under its column's name), are built from the components |
| S01 / Activer une localité | `S01-activer-une-localite` | Activate a locality, after previewing affected branches and opportunities | | `screens/S01-activer-une-localite.png`, F27 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-geography` (`flow.tsx`, `PreviewView`). Differences: "Demandes ouvertes concernées" in place of F27's "Opportunités publiées concernées", since the contract's `open_requests` counts only open requests; a row "Acheteurs concernés" from the contract's `impact.buyers`; "Aperçu valable encore …", counted from the server's time (T1); the effect's text counts no zones and speaks in the future like the others ("Les zones déjà actives de la localité deviendront…"); handoff 1's "Accès à la décision" card (F48), which the plan's shared panel keeps and F27 leaves out. The 390, 320 and 200 % layouts are built from the components |
| S01 / Désactiver une localité | `S01-desactiver-une-localite` | Deactivate a locality, after its preview; existing records kept (spec §02) | | `screens/S01-desactiver-une-localite.png`, F28 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-geography` (`flow.tsx`, `PreviewView`, the warning card). Same differences as S01 / Activer une localité, the access card included. The 390, 320 and 200 % layouts are built from the components |
| S01 / Aperçu périmé | `S01-apercu-perime` | The preview expired or the data changed: preview again | | `screens/S01-apercu-perime.png`, F29 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-geography` (`flow.tsx`, `StaleView`): when the API answers STATE_CONFLICT, NOT_FOUND or PREVIEW_STALE, or when the page's own count from the server's time reaches zero (T1). Differences: "Prévisualiser à nouveau" keeps the reason already typed, without showing it; for a zone, the scope card lists its branches (F48); when the list read again shows the change already in place (another operator's, or a first attempt whose answer was lost), "Changement déjà en place" replaces F29's card and the history replaces "Prévisualiser à nouveau", so the opposite change is never offered with this one's reason (snapshot `S01-changement-deja-en-place`). The web lane's `web/st1-geography-in-place`: a preview the API refuses as asking for the state the place already has (INVALID_REQUEST naming `action`: another operator's change since the page loaded, or the history's way back after a later change) comes to the same step with "Changement déjà en place" on the API's word, even when the list read again lags, rather than a refusal (`steps.ts` `previewChange`; snapshot `S01-changement-deja-en-place-apercu`). The 390, 320 and 200 % layouts are built from the components |
| S01 / Changement appliqué | `S01-changement-applique` | The result after applying | | `screens/S01-changement-applique.png`, F30 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-geography` (`flow.tsx`, `AppliedView`). Differences: "Auteur · <name>" only when the change names its author, with no role beside it (the contract has none); the scope card adds "Acheteurs concernés"; no geography version (the plan names it; F30 shows none). The 390, 320 and 200 % layouts are built from the components |
| S01 / Historique | `S01-historique` | Geography changes: who, when, what and why (spec §19: versioned geography change) | | `screens/S01-historique.png`, F31 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-geography` (`apps/studio/app/(studio)/geographie/historique/page.tsx`). Differences: "Dernière actualisation" under the title, which F31 leaves out; no role beside the operator's name (the contract has none), "Opérateur" when the change names no one; "Consulter ou revenir sur ce changement" for administrators only, on the newest change, naming it ("Dernier changement · Ouagadougou · Inactive → Active") and its button opening the opposite change's preview; when the geography can't be read, each change shows its place's id under a notice; the older and newer pages' links; the empty and loading states, and the 390, 320 and 200 % layouts, are built from the components |

### S02 · Catalog (Catalogue)

ux §27, §19 · web lane · Stage 1. The spec's variants: Review missing variants, packaging and duplicate suggestions. Preserve historical references on merge.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S02 / Variantes manquantes | `S02-variantes-manquantes` | Missing variants | | `screens/S02-variantes-manquantes.png`, F50 of handoff 1 | built | Stage 1, the web lane's `web/st1-studio-catalog` (`apps/studio/app/(studio)/catalogue/page.tsx`; snapshots `S02-file`, `S02-file-en-revue`, `S02-file-filtree`): the proposals' queue, oldest waiting first, with a chip per status (FQ34's words) and "Tous les dossiers", columns Produit proposé (with its brand or grade and pack below), Boutique (the branch and its zone), Statut, Reçue, the status chosen kept in each proposal's link, and pages from the API's cursor; reached from the rail's Catalogue and the overview's "Examiner les propositions". Differences: F50 draws the queue with a proposal examined below it; the proposal examined (its product, pack, specs, category by name, photos or the missing-photo state, close references) opens on its own page, S02 / Proposition, with the filter kept on its way back (ux §19); F50's "Rechercher un produit ou une marque" left out, since `listStudioCatalogProposals` filters by status only; its "À compléter" column is the status; its "Informations à demander" panel is S02 / Refus avec motif, whose reason says what's missing (FQ33's default), since the contract has no request-information outcome; a "Références en doublon" card leads to the merge. The table stacks below 960 points; Stage 2: redrawn for catalog v2 (cat §6; FQ54, FQ55), the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 4; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Fusion | `S02-fusion` | Merge, after a preview | | `screens/S02-fusion.png`, F51 of handoff 1 | built | History preserved (T59). Stage 1, the web lane's `web/st1-studio-catalog` (`catalogue/fusion/flow.tsx` `PreviewView`; snapshot `S02-fusion-apercu`): the duplicate and the variant kept, what the merge moves (the contract's `affected`: branches, stock lines, units), "Historique conservé", the three checks, the reason, "Une fusion ne peut pas être annulée." and the time the preview has left on the API's clock (T1). Differences: F51's "Boutique concernée" row is the three counts, since the preview names no branch; its third check reads "Même conditionnement" without the amount; the merge stays disabled until the three checks and the reason are given, and says which lack once the reason was left. A merge whose answer was lost says it may have been made, and its retry sends the same Idempotency-Key (T54; snapshot `S02-fusion-sans-reponse`). The 390, 320 and 200 % layouts are built from the components |
| S02 / Choisir la cible | `S02-choisir-la-cible` | The variant to keep, before the merge's preview | | `screens/S02-choisir-la-cible.png`, F32 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-catalog` (`catalogue/fusion/page.tsx`, `flow.tsx` `ChooseView`; snapshots `S02-fusion-doublon`, `S02-fusion-choix`): the duplicate, then the variant kept, each found with the catalog's public search and named in the page's address, so each step can be opened again and "Changer" goes back; then "Prévisualiser la fusion". Differences: F32 starts from the variant to keep; here the duplicate comes first, as F51 orders them; the kept card is titled "Référence à conserver" with the variant's label below; F32's "Marque, variante et conditionnement identiques." becomes F51's three checks; a variant no longer active or chosen twice says so; the badge reads "Environnement dev" (D2). Merging is an administrator's: other roles see the refused state before choosing anything |
| S02 / Proposition | `S02-proposition` | A shop's proposed product: accept, match or reject | | `screens/S02-proposition.png`, F33 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-catalog` (`catalogue/[id]/page.tsx`, `flow.tsx` `ProposalView`; snapshots `S02-proposition`, `S02-proposition-photos`, `S02-proposition-refusee`): the product as the shop described it, the shop's note, its photos, the catalog's close references (`possible_duplicates`) with "Chercher une référence existante", and the three decisions. Differences: the product card adds Catégorie (named from `listCategories`), Marque or Qualité, the specs and Reçue; photos open in a new window as links (Studio loads images only from itself, `img-src 'self'`), or show the labelled missing-photo state (FQ19); a decided proposal shows its decision (reference, when, by whom, its reason or note) and no decisions, and no "Comparer au catalogue" card since `web/st1-catalog-dev` (the API lists no close reference once a proposal is decided, so the card would say none was found). An id Studio can't read, or one the API doesn't show, is "Proposition introuvable" (T7). The 390, 320 and 200 % layouts are built from the components; Stage 2: redrawn for catalog v2 (cat §6; FQ54, FQ55), the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 4; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Refus avec motif | `S02-refus-avec-motif` | Reject, with the reason the shop reads | | `screens/S02-refus-avec-motif.png`, F34 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `RejectView`; snapshots `S02-refus`, `S02-refus-enregistre`): the reason the shop reads, which says what's missing so it can propose again (FQ33), the status after confirmation, and the access card. Differences: a help line under the field; the empty field's F49 state with the button disabled. The 390, 320 and 200 % layouts are built from the components |
| S02 / Fusion bloquée | `S02-fusion-bloquee` | Merge refused: units reserved or in a Plan d'offre pool | | `screens/S02-fusion-bloquee.png`, F35 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `BlockedView`; snapshot `S02-fusion-bloquee`), after `UNITS_COMMITTED` at the preview or the merge. Differences: F35's "Stock concerné" and "Consulter les allocations" left out, since the refusal carries no counts and Stage 1 has no allocations screen; the subtitle is the duplicate's label; "Rien n’a été fusionné." added (after a merge that got no answer, that it may have been made). The 390, 320 and 200 % layouts are built from the components |
| S02 / Fusion faite | `S02-fusion-faite` | Merge done, historical references kept (T59) | | `screens/S02-fusion-faite.png`, F36 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `MergedView`; snapshot `S02-fusion-faite`): when and by whom, the duplicate, the stock movements recorded through the ledger (T22), the reason, the variant kept and "Historique conservé" (T59). Differences: "Ouvrir la référence principale" left out, since Stage 1 has no variant page in Studio; the subtitle names the operator without their role. The 390, 320 and 200 % layouts are built from the components |
| S02 / File vide | `S02-file-vide` | Empty queue, distinct from no results (spec §22); the pattern for Studio's queues | | `screens/S02-file-vide.png`, F37 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-catalog` (`catalogue/page.tsx`; snapshot `S02-file-vide`): "Aucun dossier à traiter" with the time of the API's answer and "Actualiser", apart from the filtered queue with no results ("Aucun résultat pour ces filtres", "Effacer les filtres"). Differences: F37's "Rechercher une référence" left out, since the queue filters by status only; all five chips shown; the "Références en doublon" card below. The 390, 320 and 200 % layouts are built from the components |
| S02 / Ajout | `S02-ajout` | Accept as a new variant, with a note for the record | | | built from components | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `AcceptView`; snapshot `S02-ajout-note-manquante`): the product as described, what accepting does, "Note pour le dossier" (internal: the shop never reads it; the contract makes it optional, Studio asks it for every change), the status after confirmation. For the next handoff; Stage 2: replaced by the catalog editor (S02 / Famille, Variante, Vérifications), the web lane's Stage 2 plan slice 4; the row stays (ADR-021: no inventory row is deleted) |
| S02 / Déjà au catalogue | `S02-deja-au-catalogue` | An acceptance the catalog refuses: a variant already holds the proposal's description or label | | | built from components | Stage 1, the web lane's `web/st1-catalog-dev` (`catalogue/[id]/steps.ts` `decide`, `instead`; `flow.tsx` `ProblemPanel`, `HeldButtons`; snapshot `S02-ajout-deja-au-catalogue`): after the API's 422 INVALID_REQUEST naming `outcome` (a variant holds the proposal's equivalence key, an active one its label, or the label can't be kept), "Décision non enregistrée" says so and that nothing was added, the proposal read again and the note kept; "Rattacher à une référence existante" leads, then "Confirmer l’ajout", "Refuser avec un motif" and the way back; the match and the rejection open with nothing typed (spec §6: a unique verified equivalence key). For the next handoff; Stage 2: replaced by the catalog editor (S02 / Famille, Variante, Vérifications), the web lane's Stage 2 plan slice 4; the row stays (ADR-021: no inventory row is deleted) |
| S02 / Rattachement | `S02-rattachement` | Match to an existing variant, with a note | | | built from components | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `MatchView`; snapshot `S02-rattachement`): the close references and the catalog's search as radio choices, the note, the status after confirmation; a reference chosen that left the catalog says so and keeps the form. For the next handoff |
| S02 / Décision enregistrée | `S02-decision-enregistree` | The decision recorded | | | built from components | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `RecordedView`; snapshots `S02-decision-enregistree`, `S02-refus-enregistre`): what the decision did, the product, the decision as the API answered it. A departure from the plan, which went back to the queue: the operator sees what was recorded first, then "Revenir à la file". A decision whose answer was lost says it may have been recorded, and its retry sends the same Idempotency-Key (T54; snapshot `S02-decision-sans-reponse`). For the next handoff; Stage 2: redrawn for catalog v2 (cat §6; FQ54, FQ55), the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 4; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Déjà décidée | `S02-deja-decidee` | Another decision was recorded first | | | built from components | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `ConflictView`; snapshot `S02-deja-decidee`): the proposal read again with its decision, and the text typed shown for the record, never sent again (`STATE_CONFLICT`); "Proposition modifiée" when the proposal is still in review; after an attempt that got no answer, the card says the decision recorded may be the operator's own. For the next handoff |
| S02 / Aperçu périmé | `S02-fusion-perimee` | The merge's preview out of date | | | built from components | Stage 1, the web lane's `web/st1-studio-catalog` (`flow.tsx` `StaleView`; snapshot `S02-fusion-perimee`): after `PREVIEW_STALE` or when the preview's time runs out on the API's clock (T1); "Rien n’a été fusionné.", or, after a merge that got no answer, that it may have been made; "Prévisualiser à nouveau" with the reason kept. For the next handoff |
| S02 / Catalogue | `S02-catalogue` | The catalog's families and variants, searched and filtered by category and state (cat §3.1) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Famille | `S02-famille` | One family's editor, with its variants (cat §2.1, §3.2) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Variante | `S02-variante` | One exact variant's or generic saleable entry's editor, with its versions (cat §2.2; FQ53; T64) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Vérifications | `S02-verifications` | Duplicates, schema errors and a missing image, before publishing (cat §3.2, §3.3) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Aperçu mobile | `S02-apercu-mobile` | The entry's mobile cards, before publishing (cat §3.2) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Publication enregistrée | `S02-publication-enregistree` | A version published | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Archivage | `S02-archivage` | Archiving an entry: what stops and what stays (cat §2.3, §11.1; T59, T72) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Schémas de catégorie | `S02-schemas-de-categorie` | The category tree and one category's attribute schema, in versions (cat §3.1) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Types de boutique | `S02-types-de-boutique` | Shop types and what each shows in Mes produits; never eligibility (cat §3.1; T65) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 2; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Photothèque | `S02-phototheque` | The photo library, by state (cat §3.1, §4) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 3; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Approbation d'une photo | `S02-approbation-d-une-photo` | One image reviewed: rights basis, exact or representative, alt text (cat §4.2; T71) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 3; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Photo retirée | `S02-photo-retiree` | An approved image withdrawn: replacement or placeholder, snapshots kept (cat §4.3; ADR-046; T72) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 3; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S02 / Informations demandées | `S02-informations-demandees` | Asking the submitter for missing details, with the message they read (cat §6.1; FQ54) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 4; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |

### S03 · Merchant verification (Vérification)

ux §27, §19 · web lane · Stage 1. The spec's variants: Examine evidence, approve, request changes or restrict a stated capability.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S03 / File | `S03-file` | The verification queue: each dossier with its status, branches, documents and when it was received (spec §22) | | | built from components | Stage 1, the web lane's `web/st1-studio-verification` (`apps/studio/app/(studio)/boutiques/page.tsx`): F38's chips over handoff 1's table pattern (F50): Dossier, Statut, Boutiques, Pièces, Reçu; the status chosen stays in the dossier's link and its way back; "Dossiers suivants" and "Revenir au début de la file" from the API's cursor; the table stacks below 960 points. Reached from the rail's Boutiques and the overview's "Examiner les dossiers" (the dossiers waiting). Its empty state ("Aucun dossier à traiter") apart from S03 / File filtrée (ux §19). For the next handoff |
| S03 / Dossier | `S03-dossier` | Evidence | | `screens/S03-dossier.png`, F52 of handoff 1 | built | Stage 1, the web lane's `web/st1-studio-verification` (`apps/studio/app/(studio)/boutiques/[id]/page.tsx`, `flow.tsx` `DossierView`): the shop's card (its name, its phone by its last two digits, "+226 •• •• •• 27" (T13), its categories named from `listCategories`, its registration), the shop's note, each branch's card (locality, address, landmark, the week's hours, its photos), the documents' facts (type, size, when sent: `document-card.tsx`), the history, the status card and "Plans d’offre · Non évalués" apart (spec §18), and the actions. Differences: F52's façade photo is a branch photo here, and the contract serves branch photos at public URLs, so each opens in a new window ("Ouvrir la photo 1") rather than showing in the page, since Studio's headers allow images only from Studio itself (`img-src 'self'`; the photo origin follows the api lane's uploads slice); a branch without a photo shows the labelled missing-photo state (FQ19); F52's "L’adresse et la façade doivent être contrôlées." has no field, so the status card says what the status means ("Le dossier attend une décision."); a third action, "Refuser le dossier", since F54 draws only the approvals; the subtitle counts the branches when there are several ("2 boutiques"); Support reads the dossier without its actions, under a notice; a dossier that no longer waits shows no actions and says so; an id Studio can't read, or one the API doesn't show, is "Dossier introuvable" (T7). The loading and unavailable states, and the 390, 320 and 200 % layouts, are built from the components |
| S03 / Correction demandée | `S03-correction-demandee` | Request changes | | `screens/S03-correction-demandee.png`, F53 of handoff 1 | built | Stage 1, the web lane's `web/st1-studio-verification` (`flow.tsx`, `CorrectionView`): the items to complete (FQ34's words), the message the shop reads, the status after sending. Differences: "Éléments à compléter" in place of "Pièces à compléter", since the contract's items include the name, the phone, the categories, the address, the zone and the hours as well as the documents; one field, "Message à la boutique", under F53's "Message et motif", in place of F53's message and reason, since `request_information` carries one reason, which the shop reads; F53's "La précédente pièce reste disponible dans l’historique" left out (no field says so); the access card's last line without "et les pièces examinées". The 390, 320 and 200 % layouts are built from the components |
| S03 / Décision | `S03-decision` | Approve or restrict | | `screens/S03-decision.png`, F54 of handoff 1 | built | Stage 1, the web lane's `web/st1-studio-verification` (`flow.tsx`, `DecisionView`): "Approuver la boutique" with the activities it permits (at least one), or "Approuver avec une restriction" with the activities kept (the contract's `restrict`) and "Motif de restriction", which the shop reads; the approval asks for "Note pour le dossier", internal and never shown to the shop, which the contract makes optional but the plan asks for every change; each decision keeps its own text when the operator switches between them. Differences: F54's "Capacité restreinte" field becomes the activities' checkboxes, since the contract restricts by naming the activities still permitted; F54's "et pourra demander un réexamen" left out, since Stage 1 has no appeal. A decision whose answer was lost says it may have been recorded, and its retry sends the same Idempotency-Key (T54; snapshot `S03-decision-sans-reponse`). The web lane's `web/st1-verification-dev`: a restriction keeps at most two of the three activities, since keeping all three is an approval and the API refuses it as a restriction; checking all three says so under the activities at once ("Une restriction retire au moins une activité…"), with the confirmation disabled (snapshot `S03-decision-restriction-complete`). The 390, 320 and 200 % layouts are built from the components |
| S03 / File filtrée | `S03-file-filtree` | The queue filtered, with no results (spec §22) | | `screens/S03-file-filtree.png`, F38 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-verification` (`apps/studio/app/(studio)/boutiques/page.tsx`). Differences: F38's zone chip and "Rechercher une boutique" left out, since `listStudioVerifications` filters by status only; one chip per status (FQ34's words) and "Tous les dossiers", the current one marked by its check and border as well as its colour; "Effacer les filtres" leads to the whole queue. The 390, 320 and 200 % layouts are built from the components |
| S03 / Motif d'ouverture | `S03-motif-d-ouverture` | The reason asked before a document opens (spec §32: reasoned audit) | | `screens/S03-motif-d-ouverture.png`, F39 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-verification` (`apps/studio/app/(studio)/boutiques/[id]/document.tsx`, `AskCard`): the field is "Motif de la consultation" (handoff 2's D4) in place of F39's "Motif de la décision"; "Préparer le lien du document" waits for it, and an empty send says so in words as well as F39's red edge; the subtitle names the document's branch when it has one. The 390, 320 and 200 % layouts are built from the components |
| S03 / Document protégé | `S03-document-protege` | The document's short-lived link, after the reason; the file opens outside Studio (spec §32: restricted evidence download) | | `screens/S03-document-protege.png`, F40 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-verification` (`document.tsx`): the link exists only in its `<a>` (new window, no referrer), never in the page's address, a cookie or the form's state (T14), and only over https; "Valide jusqu’au …" from the answer's `expires_at`, counted down from its `server_time` (T1), the link dropped five seconds early for the answer's way to the browser, and checked again when a background tab comes back. Differences: the placeholder names the document ("Pièce d’identité") in place of "Lien du document protégé". The 390, 320 and 200 % layouts are built from the components |
| S03 / Lien expiré | `S03-lien-expire` | The document's link expired: ask again | | `screens/S03-lien-expire.png`, F41 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-verification` (`document.tsx`): when the page's own count from the server's time reaches zero, the link leaves the page; "Demander un nouveau lien" asks for the reason again. The 390, 320 and 200 % layouts are built from the components |
| S03 / Refuser | `S03-refuser` | Reject, with the reason | | `screens/S03-refuser.png`, F42 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-verification` (`flow.tsx`, `RejectView`). Differences: F42's "Boutique" row left out, since a dossier can hold several branches; "La boutique recevra le motif du refus." without "et pourra demander un réexamen" (no appeal in Stage 1); the reason's help line; handoff 1's access card kept, as F54. The 390, 320 and 200 % layouts are built from the components |
| S03 / Décision enregistrée | `S03-decision-enregistree` | The decision recorded, with the shop's new status | | `screens/S03-decision-enregistree.png`, F43 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-verification` (`flow.tsx`, `RecordedView`), from the decision's answer: the new status, the activities permitted or the items asked, the reason ("Note ·" for an approval, which stays in the dossier's history; "Le motif est enregistré et transmis à la boutique." only for the reasons the shop reads), the time. Differences: no "Décision de Ben · Administration" line, since the answer names no operator; "Suivi de la décision" without "La demande de réexamen reste accessible."; a refusal's own snapshot (`S03-refus-enregistre`). The 390, 320 and 200 % layouts are built from the components |
| S03 / Conflit de version | `S03-conflit-de-version` | Someone else decided first: reload (T54) | | `screens/S03-conflit-de-version.png`, F44 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-verification` (`flow.tsx`, `ConflictView`), with the dossier read again: "Vérification · <status> · <time>", the reason typed kept for the next form, "Recharger le dossier", "Confirmer la décision" disabled. Differences: F44's title for a dossier already decided (STATE_CONFLICT); "Le dossier a été modifié" when it changed but still waits (VERSION_CONFLICT); "Le texte revient dans le même formulaire après rechargement du dossier.", since the reason fills only the form and decision it was typed in again, so an approval's note never lands in a field the shop reads; "Recharger le dossier" and every way back read the dossier again. The 390, 320 and 200 % layouts are built from the components |

### S04 · Buyer support (Support acheteurs)

ux §27, §19 · web lane · Stage 2. The spec's variants: Find an account with masked identifiers, record access reason and handle recovery/deletion requests.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S04 / Recherche masquée | `S04-recherche-masquee` | Masked identifiers |  | | requested 3 | T13; In handoff 3's brief (part 2) |
| S04 / Motif d'accès | `S04-motif-d-acces` | Access reason |  | | requested 3 | In handoff 3's brief (part 2) |
| S04 / Récupération ou suppression | `S04-recuperation-ou-suppression` | Recovery/deletion requests |  | | requested 3 | In handoff 3's brief (part 2) |
| S04 / Aucun compte trouvé | `S04-aucun-compte-trouve` | No account matches, apart from an empty queue | | | requested 3 | ux §19; In handoff 3's brief (part 2) |
| S04 / Compte | `S04-compte` | The account opened, still masked, with its allowed actions | | | requested 3 | T8, T13; In handoff 3's brief (part 2) |
| S04 / Demande traitée | `S04-demande-traitee` | A recovery or deletion request handled, with who, when and why | | | requested 3 | spec §32; In handoff 3's brief (part 2) |
| S04 / Avis signalés | `S04-avis-signales` | Reported reviews' queue (spec §19's accounts and support; §20) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 6; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |
| S04 / Avis signalé | `S04-avis-signale` | One reported review, hidden or kept with a reason; the shop can't remove it (spec §20) | | | new | Stage 2, the web lane's Stage 2 plan (`docs/plans/stage-2-web.md`) slice 6; for handoff 3, in the app lane's revision for PR #84 (the plan's section 6) |

### S05 · Content moderation (Modération)

ux §27, §19 · web lane · Stage 2. The spec's variants: Review individual requests, buyer-authored plans, eligibility of proposals and retail freshness. Log the decision and its effect on each active object.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S05 / Demandes | `S05-demandes` | Individual requests |  | | requested 3 | The reported requests, no budget (T8); In handoff 3's brief (part 2) |
| S05 / Demande | `S05-demande` | One reported request, its decision and its effect on offers, threads and reservations | | | requested 3 | No budget, phone masked (T8, T13); spec §19; In handoff 3's brief (part 2) |
| S05 / Décision enregistrée | `S05-decision-enregistree` | The moderation decision recorded | | | requested 3 | In handoff 3's brief (part 2) |
| S05 / Prix du jour | `S05-prix-du-jour` | Retail freshness |  | | spec only | Stage 3 |
| S05 / Plans d'achat | `S05-plans-d-achat` | Buyer-authored plans and proposals |  | | spec only | Stage 7 |

### S06 · Campaign and stock (Plans d'offre et stock)

ux §27, §19 · web lane · Stage 6. The spec's variants: View configured edition, pool, cutoff roster and locked price. Escalate deficits or fulfillment failures.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S06 / Édition | `S06-edition` | Edition, pool, counts |  | | spec only |  |
| S06 / Liste de clôture | `S06-liste-de-cloture` | Cutoff roster and locked price |  | | spec only | Read-only (T36) |
| S06 / Suspension | `S06-suspension` | Suspend new joins |  | | spec only |  |

### S07 · Dispute cases (Litiges)

ux §27, §19 · web lane · Stage 4. The spec's variants: Assign, request evidence, hold disputed settlement, resolve and expose appeal status.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S07 / Dossier | `S07-dossier` | Case |  | | spec only |  |
| S07 / Règlement bloqué | `S07-reglement-bloque` | Settlement held |  | | spec only |  |
| S07 / Recours | `S07-recours` | Appeal status |  | | spec only |  |

### S08 · Announcements (Annonces)

ux §27, §19 · web lane · Stage 8. The spec's variants: Preview audience, locality, message and timing. Confirm the intended recipients before dispatch.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S08 / Audience | `S08-audience` | Preview audience |  | | spec only |  |
| S08 / Confirmation | `S08-confirmation` | Confirm recipients |  | | spec only | Ask first (CLAUDE.md, "Git") |

### S09 · Payment lookup (Paiements)

ux §27, §19 · web lane · Stage 4. The spec's variants: Search an original or provider reference and distinguish debit status, seat and amount.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S09 / Recherche | `S09-recherche` | Lookup |  | | spec only |  |
| S09 / Débit sans place | `S09-debit-sans-place` | Debit without seat |  | | spec only |  |

### S10 · Refund exceptions (Remboursement)

ux §27, §19, §20 · web lane · Stage 4. The spec's variants: Inspect existing instruction and evidence, verify status and route an overdue case.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S10 / Remboursement / Bureau | `S10-remboursement-bureau` | Refund case at desktop width (render) | `ux-v1/S10-remboursement-bureau.png` | `screens/S10-remboursement-bureau.png`, F22 of handoff 0 | received 0 | KD12; In handoff 0's brief |
| S10 / Remboursement / Étroit | `S10-remboursement-etroit` | Stacked at narrow widths (ux §20) |  | | spec only |  |
| S10 / Remboursement / Prestataire injoignable | `S10-remboursement-prestataire-injoignable` | Partner unreachable |  | | spec only | Owner and next escalation (ux §20) |

### S11 · Settlement (Règlements)

ux §27, §19 · web lane · Stage 4. The spec's variants: Review eligible proceeds, fee/hold lines, recipient verification and permitted approvals.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S11 / Lot | `S11-lot` | Batch |  | | spec only |  |
| S11 / Approbation | `S11-approbation` | Permitted approvals |  | | spec only | No lone manual release (T43) |

### S12 · Reconciliation (Rapprochement)

ux §27, §19 · web lane · Stage 4. The spec's variants: Inspect unmatched amounts, attach statement evidence and resolve with an auditable adjustment.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S12 / Écarts | `S12-ecarts` | Unmatched amounts |  | | spec only |  |
| S12 / Ajustement | `S12-ajustement` | Auditable adjustment |  | | spec only |  |

### S13 · Business and analytics (Activité)

ux §27, §19 · web lane · Stage 8. The spec's variants: Read subscription states, supply coverage, conversion and measurement definitions.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S13 / Indicateurs | `S13-indicateurs` | Supply, conversion, definitions |  | | spec only |  |
| S13 / Abonnements | `S13-abonnements` | Subscription states |  | | spec only | FQ10 |

### S14 · Permissions and controls (Accès et réglages)

ux §27, §19 · web lane · Stage 1. The spec's variants: Manage access and feature flags. Show impact, reason, audit trail and rollback path.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| S14 / Droits | `S14-droits` | Access | | `screens/S14-droits.png`, F55 of handoff 1 | built | Stage 1, the web lane's `web/st1-studio-controls` (`apps/studio/app/(studio)/parametres/droits/page.tsx`; snapshot `S14-droits`): each operator masked (name, the number's last two digits, roles, second factor, last sign-in), read-only, with "Attribution des rôles" saying roles are granted by the `ops` workflow; no operator yet, the API not answering, and the refused state for the other roles (F47). Differences: F55's edit controls ("Enregistrer les droits", "Retirer l’accès"), its "Portée" column, its "Droits de Debby" checklist and its "Accès financiers" panel have no data in the contract, which has only `listStudioStaff`; the number, second factor and last sign-in columns are the plan's (T13). The 390, 320 and 200 % layouts are built from the components |
| S14 / Interrupteurs | `S14-interrupteurs` | Feature flags | | `screens/S14-interrupteurs.png`, F56 of handoff 1 | built | Paid joins off outside dev (T44). Stage 1, the web lane's `web/st1-studio-controls` (`apps/studio/app/(studio)/parametres/interrupteurs/flow.tsx` `ListView`; snapshot `S14-interrupteurs`): each feature's switches from the widest scope to the narrowest, under "Une portée plus étroite ne peut que fermer ce qu’une portée plus large a ouvert", the change each offers, a new switch at a locality, a zone, or a merchant or one of its branches found by business name (since `web/st1-switches-dev`: `?commerce=`, listStudioMerchants; snapshot `S14-nouvel-interrupteur-commerce`), and paid joins as the environment allows them: "Environnement dev" with "Participations payantes simulées" on `dev`, "Hors dev" with F56's "Activation bloquée" elsewhere. Differences: F56 draws paid joins alone, both environments side by side and "Environnement dev" as a scope, which isn't a `FeatureScope`; a Studio sees only its own environment, so it shows its own switches for every feature and scope; F56's "Preuves requises" card has no data in the contract; F56's reason panel is in the switch's preview (S14 / Aperçu d'un interrupteur); the merchant search, its results line and the merchants' groups in "Portée" are built from the components; with no switch set at all, each feature says "Aucun interrupteur pour cette fonctionnalité : elle reste fermée partout." (snapshot `S14-aucun-interrupteur`, `dev` before the founder opens a feature); the "Dernière actualisation" line under the title (the API's answer's time, T52) isn't in F56. Between 960 and 1199 points the side column goes under the switches, so the tables' words fit. The 390, 320 and 200 % layouts are built from the components |
| S14 / Historique | `S14-historique` | Audit trail and rollback |  | `screens/S14-historique.png`, F46 of handoff 2 | built | Stage 1 for the feature switches' history (web lane, `docs/plans/stage-1-web.md`; handoff 2's brief); Stage 8 for the rest of the audit trail; F46 of handoff 2 received, for the web lane to build from; handoff 2's D2: Studio's environment badge reads "Démonstration" on the mock and comes from `StudioOverview.environment`, on `main` since the api lane's PR #39. Built by the web lane's `web/st1-studio-controls` (`apps/studio/app/(studio)/parametres/interrupteurs/historique/page.tsx`; snapshot `S14-historique`): who and when, the change and its scope with before and after (a switch's first version: "Aucun interrupteur à cette portée"), the reason; "Revenir sur le changement" with "Prévisualiser le retour en arrière" for the newest change, unless no switch can undo it; older pages by the API's cursor; no change yet; the API not answering. A later version's before is inferred as the opposite of its after, since the contract's `FeatureSwitchChange` carries no previous state: Studio never asks for a change that leaves a switch as it was (S14 / Déjà en place), and the web lane asked the api lane to refuse one. Differences: no role beside the operator's name (F46's "Ben · Administration"), since the contract's `Operator` carries none; F46's paid-joins card is on the list and the overview; "Revenir sur le changement" adds a "Dernier changement" line naming the change it undoes, which F46 leaves to the table's first row. The 390, 320 and 200 % layouts are built from the components |
| S14 / Aperçu d'un interrupteur | `S14-apercu-d-un-interrupteur` | A feature switch's impact, before the reason and the confirmation (spec §19) | | `screens/S14-apercu-d-un-interrupteur.png`, F45 of handoff 2 | built | Web lane, Stage 1 (`docs/plans/stage-1-web.md`); handoff 2's brief; F45 of handoff 2 received, for the web lane to build from; handoff 2's D2: Studio's environment badge reads "Démonstration" on the mock and comes from `StudioOverview.environment`, on `main` since the api lane's PR #39. Built by the web lane's `web/st1-studio-controls` (`flow.tsx` `PreviewView`; snapshot `S14-apercu-d-un-interrupteur`): "Changement envisagé" (before, from the switches read beside the preview, left out when they can't be read; after; "À la confirmation"), "Impact prévu" in the contract's counts with what the switch does, then the reason and the time the preview has left on the API's clock (T1). Differences: F45's "Localités concernées" and "Prix publiés concernés" aren't in the contract's `Impact` (branches, buyers, open requests); F45's "Continuer vers le motif" step is one with F56's reason panel, under F45's "Étape suivante", as S01's preview does; F45's paid-joins card is on the list and the overview; the "Accès à la décision" card under the reason (the viewer's role, as S01's preview shows it) isn't in F45. The 390, 320 and 200 % layouts are built from the components |
| S14 / Aperçu périmé | `S14-apercu-perime` | A switch's preview out of date | | | built from components | Stage 1, the web lane's `web/st1-studio-controls` (`flow.tsx` `StaleView`; snapshot `S14-apercu-perime`): after `PREVIEW_STALE` or `NOT_FOUND`, or when the preview's time runs out on the API's clock (T1), unless an attempt got no answer (T54); "Prévisualiser à nouveau" with the reason kept; the switches read again, and a switch already in place says "Changement déjà en place" with the history, never offered again. For the next handoff |
| S14 / Déjà en place | `S14-deja-en-place` | A switch asked for that's already in place | | | built from components | Stage 1, the web lane's `web/st1-studio-controls` (`flow.tsx` `StaleView`, `unchanged`; snapshot `S14-deja-en-place`): a preview whose switch the list read beside it shows already in that state (the new switch's form, another operator's change, or the history's way back after a later change): "Changement déjà en place" with the history and the way back to the switches, no reason and nothing to confirm. Since `web/st1-switches-dev`, when no switch is set at that scope (the API's `INVALID_REQUEST` naming `enabled`: a locality closed, or a narrower scope turned on, by having none), it says what having none means instead ("Aucun interrupteur n’ouvre cette fonctionnalité à cette portée : elle y est déjà fermée. Rien n’a été modifié." or "Aucun interrupteur ne ferme cette fonctionnalité à cette portée : elle y suit déjà les portées plus larges. Rien n’a été modifié."), with no history, since no change made it so (snapshot `S14-aucun-interrupteur-a-cette-portee`). For the next handoff |
| S14 / Activation bloquée | `S14-activation-bloquee` | Paid joins turned on outside `dev`, refused (T44) | | | built from components | Stage 1, the web lane's `web/st1-studio-controls` (`flow.tsx` `LockedView`; snapshot `S14-activation-bloquee`): `PAID_JOINS_LOCKED` at the preview, before any reason, or at the change; "Participations payantes hors dev · Désactivées" with F56's lock words, and "Rien n’a été modifié." For the next handoff |
| S14 / Interrupteur modifié | `S14-interrupteur-modifie` | A switch made | | | built from components | Stage 1, the web lane's `web/st1-studio-controls` (`flow.tsx` `AppliedView`; snapshot `S14-interrupteur-modifie`): what changed and where, the operator, the counts it was decided on, before (as the list read beside the preview said; "Aucun interrupteur à cette portée" for a switch's first version) and after, and the reason recorded, with the history. For the next handoff |
| S14 / Réservé aux administrateurs | `S14-reserve-aux-administrateurs` | Support opening an administrator's screen: refused (spec §32) | | `screens/S14-reserve-aux-administrateurs.png`, F47 of handoff 2 | built | Stage 1, the web lane's `web/st1-studio-geography` (`apps/studio/app/(studio)/refused.tsx`): an action the roles no longer allow, refused by the API mid-session, and a page they don't open (Finances on S01 / Localités et zones). Differences: a screen two roles open names them ("Cet écran demande le rôle Administration ou Support."); the refusal's reference under the roles; when the viewer holds a role that may do it, the refusal isn't about roles, and says only "Le service a refusé cette action." with "Si le refus continue" ("ce changement" until `web/st1-studio-verification`, which refuses a document's reading as well as a change); the way back is the page's own ("Revenir aux localités" after an action, "Revenir au dossier" in S03). The 390, 320 and 200 % layouts are built from the components |
| S14 / Nouvel interrupteur · commerce | `S14-nouvel-interrupteur-commerce` | A new switch at a merchant or one of its branches, the merchant found by business name | | | built from components | Stage 1, the web lane's `web/st1-switches-dev` (`flow.tsx` `NewSwitch`, `page.tsx`; snapshot `S14-nouvel-interrupteur-commerce`): "Chercher un commerce" loads `?commerce=` (1 to 80 characters, `src/switches.ts` `merchantQueryOf`), which asks `listStudioMerchants` and keeps only each merchant's id and name and each branch's id, name and zone (T9); the line under the search says what it found and takes focus ("Résultats pour « … »", "Premiers résultats pour « … »" when the API has more, "Aucun commerce ne correspond à « … »", or the search not answering), and "Portée" gains one group per merchant: "<name> · tout le commerce", then "<branch> · <zone>", the first merchant chosen. For the next handoff |
| S14 / Aucun interrupteur | `S14-aucun-interrupteur` | The switches with none set anywhere | | | built from components | Stage 1, the web lane's `web/st1-switches-dev` (`flow.tsx` `ListView`; snapshot `S14-aucun-interrupteur`): `dev` before the founder opens a feature (the api lane seeds none): each feature says "Aucun interrupteur pour cette fonctionnalité : elle reste fermée partout.", with no table, and the new switch's form offered. For the next handoff |

### W01 · Public campaign (Plan d'offre public)

ux §27, §21 · web lane · Stage 6. The spec's variants: Read the live price ladder, next drop and pickup terms. Sharing opens the public link. Continue in the app for checkout.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| W01 / Campagne | `W01-campagne` | Campaign opened from a link (render) | `ux-v1/W01-campagne.png` | `screens/W01-campagne.png`, F23 of handoff 0 | received 0 | KD1; In handoff 0's brief |
| W01 / Bureau | `W01-bureau` | Desktop width |  | | spec only |  |
| W01 / Clôturée | `W01-cloturee` | Closed |  | | spec only | Explains the outcome, no payment (T16) |
| W01 / Annulée | `W01-annulee` | Canceled |  | | spec only |  |

### W03 · Public storefront (Boutique publique)

ux §27, §21 · web lane · Stage 2. The spec's variants: View branch details, current opportunities and verified reviews. Handle restricted or closed branch.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| W03 / Fiche | `W03-fiche` | Branch details |  | | requested 3 | In handoff 3's brief (part 2) |
| W03 / Restreinte ou fermée | `W03-restreinte-ou-fermee` | Restricted or closed |  | | requested 3 | In handoff 3's brief (part 2) |
| W03 / Introuvable | `W03-introuvable` | An unknown or unpublished link, worded exactly as a missing page | | | requested 3 | T7, T16; In handoff 3's brief (part 2) |
| W03 / Sections vides | `W03-sections-vides` | No current price, no opportunity and no review yet | | | requested 3 | Prices and Plans d'offre come with Stages 3 and 6; In handoff 3's brief (part 2) |

### W04 · Public buying plan (Plan d'achat public)

ux §27, §21 · web lane · Stage 7. The spec's variants: Show public desired price, interested count, creator, zone and proposals. Sign in to join without payment.

| State | Slug | Spec's variant | Render | Final frame | Status | Notes |
|---|---|---|---|---|---|---|
| W04 / Plan | `W04-plan` | Public plan |  | | spec only | Aggregates only (T12) |
| W04 / Clôturé | `W04-cloture` | Closed |  | | spec only |  |

### Pages the specs imply without an id

| State | Slug | Lane | Stage | Status | Notes |
|---|---|---|---|---|---|
| Site / Confidentialité | `Site-confidentialite` | web | 8 | new | Counsel's text (FQ22) |
| Site / Conditions | `Site-conditions` | web | 8 | new | Counsel's text (FQ22) |
| Site / Aide | `Site-aide` | web | 8 | new | Support contact |
