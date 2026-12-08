# Handoff 1: the check of Claude Design's delivery

First checked by the api thread on 7 December 2026 (its draft check, kept with the founder's attachment outside the repository), against `docs/design/handoff-1/brief.md` and `docs/DESIGN-HANDOFF.md`. Brought into the repository and checked again by the app lane on 8 December 2026, in the design PR `app/st0-handoff-0`, which brings handoffs 0 and 1 in together: the founder sent both before either was on `main`, and one PR keeps `design/reference/INVENTORY.md` from conflicting with itself. Studio's frames (F46 to F56) are the web lane's to build from.

The departure from `docs/plans/stage-0.md` section 6: handoff 1 was sent before handoff 0's component sheet was on `main` (the founder's choice, 7 December 2026, 12:34 UTC). It was drawn in the Claude Design project that made handoff 0, from `main`'s specs (`source-manifest.json`: 7 of 7 files at `main`'s blobs), so it builds on the same component sheet.

## The file

- `Mon_Bro_Design_Handoff_1.zip`, attached by the founder on 7 December 2026 at 15:05 UTC. SHA-256 `7e2b1508ac5dafa3544666934d9feaaef005b50354a02aa432c030f3fcdce960`, 13.3 MB.
- 133 entries, 17.2 MB unpacked. No links, absolute paths or `.git`, so nothing was skipped.
- Kept as it arrived, outside the repository, with the founder's other attachments, and unpacked as it arrived into `design/reference/claude-design/handoff-1/` by the app lane's design PR (`app/st0-handoff-0`, 8 December 2026): the zip's SHA-256 checked again there, and the same number of files on disk.
- What it holds:
    - `index.html` and `manifest.json`: the 61 artboards, each with its title, size, PNG, HTML, PDF page, where Android's Back goes, and its text scale;
    - `LIRE-MOI.md` and `notes.html`: the answers to the brief's two questions, the corrections from handoff 0, and the demo data;
    - `source-manifest.json`: the seven repository files it was built from, each at a blob that matches `main` today (7 of 7);
    - `Mon_Bro_Handoff_1.pdf`: 61 pages;
    - `editable/`: 61 HTML files and their shared `style.css`;
    - `png/frames/`: 61 PNGs at 2×;
    - `fonts/`: Source Sans 3 Regular, Semibold and Bold, with `OFL.txt`.
- No token was added, so there's no extra JSON.

## What was checked

1. **Every frame the brief names is there:** 61 of 61, titled exactly as the brief and in its order, from F01 "B01 / Nouvel invité" to F61 "M02 / Plans d'offre en attente / 200 %".
    - Buyer: B01 (3), B02 (6), B03 (6), B29 (3), B04 (2).
    - Espace Pro: M01 (3), M02 (6), M03 (3), M07 (3), M11 (4), M20 (3), M21 (3).
    - Studio: S01 (4), S02 (2), S03 (3), S14 (2).
    - Narrow and large text: F57 to F61.
2. **Sizes.** Every PNG is exactly twice its artboard in `manifest.json`:
    - 390 points wide;
    - 320 for F57 "B02 / Code / 320" and F59 "B03 / Zones / 320";
    - 1280 × 800 for Studio (2560 × 1600 pixels).

    Heights show the whole scroll, from 844 to 2670 points (F61 at 200 %), as the brief welcomed. F58, F60 and F61 are marked at text scale 2. Every phone frame marks where Android's Back goes; Studio's don't need it.
3. **Brand.**
    - Every colour is a token from `design/reference/brand/tokens/mon_bro.json`.
    - The wordmark and the B are the brand files' own SVG paths, and the icons are handoff 0's.
    - Coral #E05C48 appears only as the small dot on the "Plan d'achat" badge.
4. **Type.** Only Source Sans 3 (Regular, Semibold and Bold), with tabular figures.
5. **No photographs.** No `<img>` and no external URL. Products and the shop's façade show the labelled missing-photo state.
6. **Copy.**
    - Plan d'achat, Plan d'offre and Prix du Jour are always capitalised (FQ27).
    - Tu for buyers, vous for shops and Studio: no "vous" in a buyer frame, no "tu" in a shop or Studio frame.
    - Fixtures only: Ben, Debby and the brief's shops, on Wednesday 2 December 2026. The TV stock in M11 is placed at Maison Awa · Gounghin, a fixture choice the spec leaves open.
    - Dates with the day and hour: "4 décembre à 18 h", "2 décembre à 08:40", "2 décembre à 09:05", as FQ29's default writes them.
    - The phone: "+226 · Burkina Faso" labelled at entry, and the masked "+226 •• •• •• 27" only on the code steps.
    - No "À confirmer" anywhere.
7. **The notes from handoff 0's check are applied.**
    - B02 / Numéro shows the number as it's typed (handoff 0's D2 is resolved).
    - The Plan d'offre card on F20 shows its real maximum, upfront amount, places and close.
    - The frames are full-length.
8. **The numbers in the frames add up.**
    - F20's Plan d'offre card: 12 000 F provisional at 24/30 paid, 15 000 F maximum, 3 000 F to pay now, 10 000 F at the next tier, "Encore 6 acheteurs", close "4 décembre à 18 h". Debby's Plan d'achat: Smart TV 43 pouces, 110 000 F desired, 47 interested.
    - M11's stock counts each unit once (spec §09): 50 on hand = 5 ordinary reservations + 30 in the Plan d'offre's pool + 15 free. F39 refuses an allocation larger than the 15 free units.
9. **The two questions.**
    - Q1, Studio's sign-in: three steps in a row (the number, the SMS code with the masked destination, then the authenticator's six-digit code). S01 / Connexion shows the third step, with the verified number above it and a way to change it. A wrong or expired authenticator code reads "Code incorrect ou expiré. Saisissez le code actuel de votre application." beside the field. The Studio session opens only after both factors. This matches the contract in PR #9.
    - Q2, M02: two separate panels, "Vérification de la boutique" and "Plans d'offre", each with its title, status, consequence and pictogram. "M02 / Plans d'offre en attente" shows an approved shop that can answer requests and confirm Prix du Jour, with Plan d'offre creation blocked, its reason beside it, and the settlement profile as the next step.
    - S14 shows paid joins off in every environment outside `dev`, where the simulated partner runs (T44).

## Differences for the build (none blocks the delivery)

- **D1. F20, the card amounts:** the five amounts ("12 000 F", "15 000 F", "3 000 F", "10 000 F", "110 000 F") use a narrow no-break space before "F". T48 asks for a no-break space there (U+00A0), as `formatAmountShort` in `@monbro/domain/format` writes it. The build uses the formatter.
- **D2. Punctuation:** 20 strings have an ordinary space before "!" or "?" ("Heureux de te revoir !", "Besoin d'aide ?"), as in handoff 0 (its D4). The build's strings use a no-break space, as the copy lint requires (T48).
- **D3. M20's opening hours:** "08:00" and "18:00" (F22, F41, F42). FQ29's default writes a whole hour as "8 h" and "18 h". Opening hours have no rule of their own; the app lane uses the formatter's form unless the founder says otherwise.
- **D4. M11's "Pool du Plan d'offre":** an English word on four frames (F36 to F39). The specs give no French label for the pool. The app lane adds a question to `docs/QUESTIONS.md` with a French default.
- **D5. Studio's second-factor copy, for the web lane:** the design's wrong-code line ("Code incorrect ou expiré. Saisissez le code actuel de votre application.") differs from Studio's shell (`apps/studio/strings/studio.json`, `secondFactor.wrongMany`: "Ce code ne correspond pas. Il reste … essais avant le blocage du compte."). The design also shows the authenticator's digits as dots while they're typed. The web lane settles both when it builds S01 from this frame.

## Not checked here

- Rendering the HTML through Playwright: the PNGs already match the artboards at 2×.
- A side-by-side comparison of every frame with the spec's screen rows, beyond the text, the classes and the contact sheets.
- Contrast measured pixel by pixel: the tokens' pairs were measured in the starter pack.
- 48-point targets measured frame by frame.

## What the design PR did (app lane, 8 December 2026)

- **Checked the zip again:** its SHA-256 matches the line above, and it unpacked to the number of files `manifest.json` and the draft give, with no links.
- **Named the files** by `docs/DESIGN-HANDOFF.md`'s naming rule, from each artboard's title in `manifest.json`: a frame "<id> / <state>" became `screens/<slug>.png`, a narrow or 200 % frame `screens/<slug>-320.png` or `-200.png`. Every title matched an inventory state's slug, so no state was added.
- **Copied the delivered PNGs as they are,** rather than rendering the HTML again: each is exactly twice its artboard in `manifest.json` (the naming script in `docs/design/handoff-0/check.md` asserted it for every file). They are Claude Design's own renders: the PDF embeds only Source Sans 3 and the HTML loads only the three files in `fonts/` (the api thread's check, item 4), and B01 / Nouvel invité and B02 / Numéro were looked at; no frame was rendered again in the session, so no font could be swapped in by it. Nothing in a frame was changed.
- **Kept the full-length frames** (handoff 0's D5): heights follow each frame's scroll, not 844 points. The `app` workflow's contact sheets scale them.
- **Marked the states** in `design/reference/INVENTORY.md`: `received 1`, with the frame's file and its key; the states already `built` from a frame kept their status, with the file now named.
- **The differences above** are written into the rows they touch, and are for the build: the rule wins until the founder decides. D4 is FQ30 in `docs/QUESTIONS.md`.

## The files

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B01 / Nouvel invité | `screens/B01-nouvel-invite.png` (780×1688) | `88f2d5ed74760396` |
| F02 | B01 / Invité de retour | `screens/B01-invite-de-retour.png` (780×1874) | `418ea198248e5e00` |
| F03 | B01 / Lien conservé | `screens/B01-lien-conserve.png` (780×1970) | `46c63edfe121e989` |
| F04 | B02 / Numéro | `screens/B02-numero.png` (780×1688) | `9941a9f8c775ae5d` |
| F05 | B02 / Code | `screens/B02-code.png` (780×1688) | `66da7c608da0bded` |
| F06 | B02 / Code invalide | `screens/B02-code-invalide.png` (780×1688) | `6a30a414781de4cc` |
| F07 | B02 / Renvoi en attente | `screens/B02-renvoi-en-attente.png` (780×1688) | `c126245bc5f59fc8` |
| F08 | B02 / Numéro perdu | `screens/B02-numero-perdu.png` (780×1688) | `0c1d9db7cf132a6e` |
| F09 | B02 / Vérification interrompue | `screens/B02-verification-interrompue.png` (780×1688) | `66fe4de8aa5a3415` |
| F10 | B03 / Nom et ville | `screens/B03-nom-et-ville.png` (780×1688) | `33a532a4e96fb8ba` |
| F11 | B03 / Zones | `screens/B03-zones.png` (780×1688) | `f0efd1ca1d8f845d` |
| F12 | B03 / Intérêts | `screens/B03-interets.png` (780×1688) | `8af921707af6dfb3` |
| F13 | B03 / Choix d'invité restaurés | `screens/B03-choix-d-invite-restaures.png` (780×1688) | `a4cc8c51f3ceddbe` |
| F14 | B03 / Localité inactive | `screens/B03-localite-inactive.png` (780×1688) | `b69522f450f90060` |
| F15 | B03 / Aucune zone | `screens/B03-aucune-zone.png` (780×1688) | `0c5462d03b1c069d` |
| F16 | B29 / Mes zones | `screens/B29-mes-zones.png` (780×2544) | `bc01a0d7cdd332fd` |
| F17 | B29 / Modifications non enregistrées | `screens/B29-modifications-non-enregistrees.png` (780×1688) | `07b9b04eaf6c855a` |
| F18 | B29 / Récupération nécessaire | `screens/B29-recuperation-necessaire.png` (780×1688) | `94bed2aaee4a57cc` |
| F19 | B04 / Peu d'offres | `screens/B04-peu-d-offres.png` (780×2880) | `585fab32c56e40d9` |
| F20 | B04 / Données anciennes | `screens/B04-donnees-anciennes.png` (780×3784) | `0366843f6fe48e6b` |
| F21 | M01 / Entreprise | `screens/M01-entreprise.png` (780×1688) | `9bb5d1b6ddcd9146` |
| F22 | M01 / Première boutique | `screens/M01-premiere-boutique.png` (780×1970) | `3ad756f27882c6d9` |
| F23 | M01 / Dossier incomplet | `screens/M01-dossier-incomplet.png` (780×1688) | `84b2dc19580d3f24` |
| F24 | M02 / En examen | `screens/M02-en-examen.png` (780×1688) | `8eabc83895b0c5f0` |
| F25 | M02 / Informations demandées | `screens/M02-informations-demandees.png` (780×1956) | `91996927c61b342f` |
| F26 | M02 / Approuvée | `screens/M02-approuvee.png` (780×1708) | `3ba2decfb399bf0d` |
| F27 | M02 / Restreinte | `screens/M02-restreinte.png` (780×1688) | `482aa0a4e1174942` |
| F28 | M02 / Refusée | `screens/M02-refusee.png` (780×1688) | `81274309b2bef5bb` |
| F29 | M02 / Plans d'offre en attente | `screens/M02-plans-d-offre-en-attente.png` (780×2248) | `a4d00cd9f90cd6e4` |
| F30 | M03 / Changer de boutique | `screens/M03-changer-de-boutique.png` (780×1688) | `94122457f3fd2441` |
| F31 | M03 / Garder le brouillon | `screens/M03-garder-le-brouillon.png` (780×1688) | `d053bca40464d76a` |
| F32 | M03 / Rôle actif | `screens/M03-role-actif.png` (780×1688) | `92f55bb9fe30dc9d` |
| F33 | M07 / Recherche | `screens/M07-recherche.png` (780×1920) | `05a13aabf7ca4550` |
| F34 | M07 / Produit proposé | `screens/M07-produit-propose.png` (780×2122) | `896bf147ea5c9ff6` |
| F35 | M07 / En revue | `screens/M07-en-revue.png` (780×1688) | `eb574617e8681256` |
| F36 | M11 / Comptage | `screens/M11-comptage.png` (780×1760) | `b4c5adba979f0330` |
| F37 | M11 / Historique | `screens/M11-historique.png` (780×2018) | `be8869c7033c9d9d` |
| F38 | M11 / Écart | `screens/M11-ecart.png` (780×1924) | `678a5648059c4987` |
| F39 | M11 / Allocation refusée | `screens/M11-allocation-refusee.png` (780×1876) | `7d81b6314663ed07` |
| F40 | M20 / Fiche | `screens/M20-fiche.png` (780×1736) | `c9464a960de63caa` |
| F41 | M20 / Horaires | `screens/M20-horaires.png` (780×1708) | `019f44e31398b206` |
| F42 | M20 / Aperçu public | `screens/M20-apercu-public.png` (780×1688) | `76b6d1c510680f2e` |
| F43 | M21 / Inviter | `screens/M21-inviter.png` (780×1772) | `50090f5917a077f9` |
| F44 | M21 / Droits par boutique | `screens/M21-droits-par-boutique.png` (780×1730) | `5513ed3edd5da9ac` |
| F45 | M21 / Accès retiré | `screens/M21-acces-retire.png` (780×1688) | `f8549f2db4c8aa8c` |
| F46 | S01 / Connexion | `screens/S01-connexion.png` (2560×1600) | `226f6e6ded5b48bd` |
| F47 | S01 / Bureau | `screens/S01-bureau.png` (2560×1600) | `7fde577cba347e28` |
| F48 | S01 / Activer une zone | `screens/S01-activer-une-zone.png` (2560×1600) | `77de48354e814e9d` |
| F49 | S01 / Désactiver | `screens/S01-desactiver.png` (2560×1600) | `0480431b9c9f721e` |
| F50 | S02 / Variantes manquantes | `screens/S02-variantes-manquantes.png` (2560×1600) | `eea1bc10490bfff1` |
| F51 | S02 / Fusion | `screens/S02-fusion.png` (2560×1600) | `c1c2ce8151b36c96` |
| F52 | S03 / Dossier | `screens/S03-dossier.png` (2560×1600) | `6bed2987c929efdb` |
| F53 | S03 / Correction demandée | `screens/S03-correction-demandee.png` (2560×1600) | `3b5dbd24885780da` |
| F54 | S03 / Décision | `screens/S03-decision.png` (2560×1600) | `2b369a97da48fcb5` |
| F55 | S14 / Droits | `screens/S14-droits.png` (2560×1600) | `aeee66bb3cc9ea66` |
| F56 | S14 / Interrupteurs | `screens/S14-interrupteurs.png` (2560×1600) | `192b3c30eb79215b` |
| F57 | B02 / Code / 320 | `screens/B02-code-320.png` (640×1688) | `8de6a2928ededa2b` |
| F58 | B02 / Code / 200 % | `screens/B02-code-200.png` (780×1688) | `caec802a549daecd` |
| F59 | B03 / Zones / 320 | `screens/B03-zones-320.png` (640×1688) | `3ffa1b07042bdcde` |
| F60 | B03 / Zones / 200 % | `screens/B03-zones-200.png` (780×2606) | `feacbb35983ca55f` |
| F61 | M02 / Plans d'offre en attente / 200 % | `screens/M02-plans-d-offre-en-attente-200.png` (780×5340) | `0fb76b33c8690f41` |
