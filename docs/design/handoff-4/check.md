# Handoff 4: the check of Claude Design's delivery

Checked by the app lane on 20 December 2026, against `docs/design/handoff-4/brief.md` as it is on `main` since PR #209 (`2b57b1d`) and `docs/DESIGN-HANDOFF.md`, in this design PR, `app/st2a-handoff-4-export` (`docs/plans/stage-2a-app.md` slice 7), which brings the eight parts into the repository. It rebuilds no screen: each state is rebuilt from its frame by the slice that builds its screen (the app lane's slice 8, `app/st2a-frames`; the web lane's Stage 2A slice 6 and its Stage 2 slices for Studio and W03). Parts 2, 7 and 8 and part 8's W03 frames are the web lane's to build from.

## The files

The founder attached parts 1 to 4 in the web thread at 00:21 UTC on 2026-12-19 and parts 5 to 8 in the app thread at 03:17 UTC on 2026-12-20 (part 7 also as its PDF alone, byte for byte the PDF inside its zip). Each zip is kept as it arrived, outside the repository, in the project's `design/handoff-4/exports/` folder, beside the two first checks made on arrival (`check-draft-parts-1-4.md`, `check-draft-parts-5-8.md`), and unpacked as it arrived into `design/reference/claude-design/handoff-4/part-1/` to `part-8/` by this PR.

| Part | What | File | SHA-256 | Size | Entries | Unpacked |
|---|---|---|---|---|---|---|
| 1 | Stage 2A in the app | `Mon_Bro_Design_Handoff_4_Part_1_Stage_2A.zip` | `2858bbc5f46274b562b61d8eec028ec3c96159d6a3c9f9c96b339b382f3be2c4` | 8.8 MB | 97 | 12.2 MB |
| 2 | Studio's AI operations (Stage 2A) | `Mon_Bro_Design_Handoff_4_Part_2_Stage_2A.zip` | `c0764eb30eb50966c1ed683a99d09fb66d9384e85cf2eb5c7af518aca528e427` | 8.8 MB | 81 | 12.0 MB |
| 3 | The buyer: search, composer, publishing, offers | `Mon_Bro_Design_Handoff_4_Part_3_Buyer.zip` | `101f56dcb1a01ead31b5e5a500e2b5d443dce7b3c6ad9691fe4a6c52015828b2` | 10.5 MB | 135 | 14.8 MB |
| 4 | The buyer: Recherches | `Mon_Bro_Design_Handoff_4_Part_4_Recherches.zip` | `940b198a6be5aa651cc73bff58799765c902711eef19db23f2f07dc8c00012f7` | 11.9 MB | 142 | 16.4 MB |
| 5 | The buyer: reservations, pickup, receipt and review, preferences | `Mon_Bro_Design_Handoff_4_Part_5_Reservations.zip` | `3141b8f34eb0a287c305e200394611ff0c1bd1f990068b9910162a868e8bc043` | 7.6 MB | 119 | 11.3 MB |
| 6 | Espace Pro | `Mon_Bro_Design_Handoff_4_Part_6_Espace_Pro.zip` | `537064de09d7c6c2dfc6673eef8744dc1e10eeda1df1d257f0eacf564c4de19e` | 16.9 MB | 259 | 26.1 MB |
| 7 | Studio's catalog | `Mon_Bro_Design_Handoff_4_Part_7_Studio_Catalogue.zip` | `2babf77aa5e4c66d6f0923a84343aadbd80aa41b7bfe35bebe6cde357fefdb73` | 36.6 MB | 291 | 58.9 MB |
| 8 | Studio's overview, accounts, cases and reports; W03 | `Mon_Bro_Design_Handoff_4_Part_8_Studio_Assistance.zip` | `fe07f3ba0056bc83495233b2ccf92df62d2c1500a2cba440d17c1012368195e7` | 27.5 MB | 229 | 41.9 MB |

- No links, absolute paths, climbing paths, backslashes or `.git` in any of them, so nothing was skipped. Each folder holds as many files as its zip has entries (1 353 in all, 194 MB), and `diff -r` against a second unpacking outside the repository finds no difference. Parts 7 and 8 are the largest a handoff has sent: most of their weight is the 2× PNGs of 1280-point desk frames (25.0 and 19.4 MB), their PDF (10.8 and 8.1 MB) and the same frames as SVG (12.9 and 7.6 MB).
- What each part holds:
    - `index.html` and `manifest.json`: the artboards, each with its key, title, size, PNG, HTML, PDF page, where Android's Back goes, and its text scale; parts 3 to 8 also carry each frame's slug, as the brief gave it;
    - `LIRE-MOI.md`, `notes.html` (and `notes.md` in parts 4 to 8): the answers to the part's questions, the demo data, the rules applied and the limits;
    - the part's paste block or its scope (`brief.txt` in parts 3 and 4, `brief-scope.md` in parts 1, 2 and 5);
    - `source-manifest.json` and `sources/`: the repository files it was built from (13, 12, 10, 10, 10, 65, 84 and 57), each at a blob this repository holds (all 261 found with `git cat-file`), with copies of the documents; parts 4 to 8 name the `evidence` screenshots they read (`main/47e05e3/app/shots/`, `main/7017ac6/web/`) without redistributing them;
    - `qa-summary.json`: Claude Design's own checks;
    - the PDF: one page per frame (34, 27, 39, 45, 27, 55, 59 and 49), native text, only Source Sans 3 Regular, Semibold and Bold embedded; parts 6, 7 and 8 also a PDF of their reference frames, and part 8 one of its notes;
    - `editable/`: one HTML file per frame, their shared `style.css` and a small `interaction.js`;
    - `png/frames/`: one PNG per frame at 2×; parts 6 to 8 also `svg/frames/` (the same with native text) and `contact-sheets/` (JPEG);
    - `fixtures.json`, `state-index.json` (not in part 8), the decision files (`copy-proposals.json` in part 1; `design-proposals.json` in part 3; `design-decisions.json` in parts 4 to 8; `copy-decisions.json` in parts 5, 7 and 8; `synthetic-copy.json` in part 4) and `review-patterns.html` (parts 1 to 4: component variants outside the frames); `export-checks.md` (parts 6 to 8), `icon-review.html` (part 6) and `gallery.css` (part 8);
    - `src/` in parts 3 to 8: the Python that generated the part, kept "to rebuild the deliverables"; nothing in the repository runs it. Each `src/` has a `requirements.txt` pinning the generator's tools (Playwright, Pillow, fontTools, pypdf, PyMuPDF), which GitHub's dependency graph may list; part 6's `src/setup.py` is one of its frame modules, not a package's set-up;
    - extras outside the brief's sequence: part 5's four variants (`variants/`, `variant-manifest.json`: V01 B23 / Nouveau code / Confirmé, V02 B24 / Frais / Libellé long, V03 B22 / Réservations hors ligne / Aucune lecture, V04 B03 / Service indisponible); parts 6, 7 and 8's reference frames (`reference-manifest.json`: 7, 14 and 4), which answer the brief's questions;
    - `proposed-icons/` in parts 3 (Refresh, Message) and 6 (Refresh, Cycle): icons proposed for the founder, not masters;
    - `assets/brand/` (parts 3 to 8): the brand's wordmarks, symbol and, in parts 6 to 8, `mon_bro.json`, each byte for byte the file in `design/reference/brand/`;
    - `fonts/`: Source Sans 3 Regular, Semibold and Bold, with `OFL.txt`.
- No token was added, so there's no extra JSON.

## What was checked

1. **Every frame the brief names is there:** 34, 27, 39, 45, 27, 55, 59 and 49, 335 in all, titled exactly as the brief and in its order (a script compares each `manifest.json` with the brief's numbered lists: 0 mismatches), keys F01 onwards in each part. Every one of the 314 inventory rows `requested 4` has its frame; F44 of part 8 (« W03 / Fiche / Résumé des avis ») redraws W03 / Fiche, a state built from handoff 3's F12, with its reviews' summary; the other 20 frames are the narrow, 200 % and 390-point frames of those states and two 390-point frames of states built from handoff 3's frames (S04 / Avis signalé, S05 / Demande).
2. **Sizes.** Every PNG is exactly twice its artboard (0 mismatches of 335, nor of the 29 extras).
    - Part 1: 29 phone frames at 390 and text scale 1; F30 (B05 / Corriger l'extraction) at 320; F31 to F34 at 200 % text.
    - Part 2: 20 desk frames at 1280; seven at 390 (the "/ 390" frames).
    - Parts 3 to 6: every frame at 390 and text scale 1 (39, 45, 27 and 55).
    - Part 7: every frame at 1280 (59).
    - Part 8: 37 at 1280; eight at 390; F02 and F46 at 320; F03 and F47 at 200 % text.
    - Full-length heights where the page scrolls. Every frame of the app marks where Android's Back goes; Studio's frames and W03's web pages, at any width, have none to mark.
3. **Brand.** Every six-digit colour in the HTML is a token of `design/reference/brand/tokens/mon_bro.json`; the others are forest at a low alpha (`#14533C1A` to `#14533C38`) for borders, rules and the loading skeleton, white at 27 % (`#FFFFFF45`), and ink at 10 and 20 % (`#172D251A`, `#172D2533`) in parts 3 to 8, as earlier handoffs did. The wordmark and the B are the brand's SVG files. One grey outside the tokens appears only in seven SVG exports: see D3.
4. **Type.** Only Source Sans 3, with `font-variant-numeric: tabular-nums` in `style.css`, in the HTML and the SVGs; the PDFs embed only Source Sans 3 Regular, Semibold and Bold (part 8's notes PDF also DejaVu Sans Mono for file names; it is no frame).
5. **No photographs, nothing fetched.** No `<img>` in the HTML, no `<image>` in the SVGs, no external URL (only the SVG namespace), and `url()` only for the fonts. Every HTML frame loads one script, its part's `editable/interaction.js`, for its own local demos (no `fetch`, no storage, no URL); nothing in the repository runs them (eslint, prettier and the copy lint skip `design/`), and the build doesn't copy them. Every catalog photo is the labelled missing-photo state with its kind, "exacte" or "représentative" (T71; FQ19, FQ56); a branch's own photos on W03 are labelled frames of the branch (part 8's F45 to F47); documents and an offer's photos are labelled file components. The only JPEGs are parts 6 to 8's contact sheets.
6. **Copy.**
    - Punctuation script over all visible text and labels of the 335 HTML frames: in parts 3 to 8, no ordinary space before !, ?, :, ;, » or F; U+202F only between digit groups; "14 h" forms with U+00A0; no whole hour written "08:00". Parts 1 and 2 put ordinary spaces inside « » (D1).
    - Tu in buyer frames. The only "vous" or "votre" there is a shop's own words (part 3's B09 conversation, part 5's F16 response, part 8's W03 "Merci pour votre retour.") or Ben's own words to a shop (part 3's F33, a message flagged for its number). Vous in Espace Pro's and Studio's frames, except Studio's messages a buyer reads, in tu as the specs ask: part 7's F15, F16, F18 and F21 (« Connais-tu la référence du modèle… ») and part 8's F16 and F17 (« ta réservation est annulée… »).
    - No mockup caption but two of the repository's own fixture texts: « Adresse de démonstration · Gounghin » (part 6's F01, F02, F47 and F48, `apps/mobile/fixtures/lab.ts`) and « Visuel provisoire de démonstration (dev) » (part 7's F25 to F27 and F59, `apps/studio/strings/studio.json`). The "Retour Android · …" lines at the foot are the Back annotation, not copy.
    - Part 1's consent line « Le traitement de ce prestataire se fait hors de Paris. » (F12, F22), which the first check of parts 1 to 4 asked to look at, is the app's own words (`apps/mobile/strings/buyer.json` `consent1Sent`, FQ96's default), drawn as written.
7. **Privacy.**
    - No budget and no "150 000" outside the buyer's own frames; the buyer is never named to a shop: no "Ben" in part 6 nor in part 1's Espace Pro frames. In Studio, "Ben · Administration" is the signed-in operator, as in handoffs 1 to 3 (part 7's « Demande de Ben » is the operator's question to a shop).
    - Numbers only in the states that flag them: part 3's F13 (B06 / Coordonnées dans une suggestion, the app's Lab fixture « 70 12 34 56 ») and F33 (« 70 00 00 00 »), part 4's F23 (« 70 00 00 00 »), part 5's F13 (a review refused for « 00 00 00 27 »). Moi, M21 and Studio show only masked numbers (« +226 •• •• •• 27 » in part 5, « +226 •• •• •• 05 » in part 6, « +226 •• •• •• 02 » and others in part 8's S04).
    - B23's code: part 5's F07 (B23 / Nouveau code) shows « 000027 » after the check, as handoff 3's D5 did; its other B23 frames show it masked or not at all; FQ50's default stands.
8. **Fixtures.** The brief's story: Ben, Wend Électronique · Pissy, Maison Awa · Gounghin, the 2 December 2026 reference date, the request RCH7-K4TX, the TCL and Hisense 43″ televisions, the shop's words « TCL 43 pouces neuf à 135 000, garantie 12 mois, valable jusqu'au 4 décembre 18 h ». Parts 6 and 8 changed a few dates and names from the old screenshots to fit the brief (D4, D5).
9. **The questions.** Each part's `LIRE-MOI.md` answers the brief's:
    - Part 1: a proposed value carries « à confirmer » and its own « Confirmer », then « ✓ Confirmé »; a value typed reads « Saisi par toi » (or « Saisi par vous »), one removed stays struck through with « Retiré »; « Continuer » waits for each. The microphone is its own 48-point target right of the field; recording shows only the time left and « Arrêter », no waveform. The consent is a screen of its own, after the phone's permission (FQ96's default), its words for counsel's review.
    - Part 2: S13's pages under Marchés, S14's under Paramètres, S02's Vocabulaire and Indexation under Catalogue, as the brief proposed; no eighth rail destination.
    - Part 3: a visible « Rechercher » beside B05's field, and at 20 results « 20 résultats affichés. Précise ta recherche pour affiner. » (proposed copy); two proposed icons.
    - Part 4: B08's conversations as their own block under the offers and « Comparer les offres », newest message first, a closed one said.
    - Part 5: « Frais déjà inclus dans ce montant. » under B24's « Payé au comptoir », the fee rows in two columns; a card « Ton avis sera public » just before « Publier mon avis » (FQ44's notice).
    - Part 6: M05 / Détail's dock with « Conversation avec l’acheteur » above « Préparer une offre » (R01); a merged reference's « Ouvrir la référence qui la remplace » as the dock's action (F31); M11's reservation movements as history rows by « Mon Bro », the other condition's count as a secondary action, Mes produits under M05 / Aucune demande, the brand list's own error, and « Cet état est déjà dans Mes produits » as an information panel (R02 to R06); two proposed icons, the frames keeping the warning triangle.
    - Part 7: a proposal's exchanges in one column, oldest first, internal notes in a locked box apart; a buyer's suggestion named in the queue by « Suggestion acheteur » and its id alone; the variant search its own form above identity and rights; the replacement images in a list of 360 points (420 at 390) with a local filter (R01 to R09).
    - Part 8: the Bureau's six queues in the brief's order, with no link for a role that can't list a queue and « Aucun dossier à traiter » at zero (R01); W03's three photos after « Boutique vérifiée » and before « Adresse et repère », one under the other at every size, never cropped; the reviews' summary under « Avis issus d’achats terminés », above the cards, with no overall average.
10. **Contact sheets** of all 335 frames were looked at: parts 6 to 8's own and sheets of parts 1 to 5 made with ImageMagick outside the repository, and a dozen frames at full size: on-brand, the branch, the labelled amount and the next action on every commercial screen, and the components of handoffs 0 to 3.

## Differences for the build (none blocks the delivery)

The rule wins until the founder decides; each is for the slice that rebuilds the state.

- **D1. Guillemets in parts 1 and 2 (both lanes).** 23 lines of part 1 (B05 / Corriger l'extraction's « Depuis tes mots « télé 43 pouces ». », M07's « Rien n’est inscrit avant « Enregistrer mes produits ». », M06's « Depuis votre description « à 135 000 ». ») and one of part 2 (F04) put ordinary spaces inside « », where `apps/mobile/strings/buyer.json`, `pro.json` and `apps/studio/strings/studio.json` put U+00A0. The build keeps the strings' spaces (T48; the copy lint).
- **D2. The Caisse role's frames have three tabs (app lane).** Part 6's ten frames drawn for the Caisse role (F35 to F38, M12; F39 to F44, M17) show Accueil, Ventes and Boutique, as handoff 3's part 2 did (its D2). The rule stands: the build keeps Espace Pro's five tabs (ux §01), and the question goes into `docs/QUESTIONS.md` with the slice that builds M04 / Caissier (Stage 2 slice 8d).
- **D3. A browser grey in seven SVG exports (both lanes).** Part 6's F13 and F22 and part 7's F23, F43, R06, R07 and R11 draw a field's placeholder in `#757575`, the browser's default, which no HTML file sets; the build draws placeholders in its own theme's colour.
- **D4. Part 8's fixtures (web lane).** To keep the cases' openings before the queue's last refresh (3 December at 11:30), part 8 opens R5JB-7TQS on 3 December at 9 h and D9PL-2KXM on 2 December at 15 h (updated at 15:20), where the code's fixtures say 4 December at 9 h and 3 December at 15 h; the kept review's decision is at 10 h, not 10:15. The sources hold two message ids, so the third decided card of S04 / Messages signalés shows « Message masqué » by its shop and outcome with no id: a third fixture id finishes that sub-label. W03's storefront is the brief's Maison Awa (« Awa Commerce », 24 reviews, the five averages) over the older W03 screenshots. Studio's fixtures serve these before a pixel comparison.
- **D5. Part 6's fixtures (app lane).** The stock read kept offline is dated 2 December at 09:30, after the 09:05 movement its history shows (the old screenshot said 08:40); the counter's reservation is R-3218, as the brief says, over the older R3K8-4TXD. The Lab's fixtures follow when slice 8 rebuilds those states.
- **D6. Proposed words and icons (both lanes).** Not yet in any string file: part 1's labels (« à confirmer », « ✓ Confirmé », « Saisi par toi », « Retiré ») and consent lines (`copy-proposals.json`); part 3's « Rechercher » and its 20-results line, and its two icons; part 5's « Frais déjà inclus dans ce montant. » and « Ton avis sera public » with its text (`copy-decisions.json`); part 6's two icons; part 7's filter hint « Identifiant ou produit ». The slice that builds a state says in its PR which proposed words it takes, as new copy for the founder; an icon waits for the founder's yes.

## Not checked here

- Rendering the HTML through Playwright: the PNGs already match the artboards at 2×.
- 48-point targets measured frame by frame (the CSS sets `min-height: 48px` on buttons, links, chips and tabs; each `qa-summary.json` reports 48).
- Contrast measured pixel by pixel: the tokens' pairs were measured in the starter pack.
- Each frame against its row's Notes word by word: the slices that rebuild the states compare them, beside their snapshots.

## What the design PR did (app lane, 20 December 2026)

- **Unpacked the eight zips** as delivered into `design/reference/claude-design/handoff-4/part-<n>/`, after checking each SHA-256 above: 97, 81, 135, 142, 119, 259, 291 and 229 files. The unpacked deliveries and the named frames went in one commit, as for handoffs 2 and 3; every file was compared with a fresh unpacking.
- **Named the files** by `docs/DESIGN-HANDOFF.md`'s naming rule with the script below, which reads each part's `manifest.json`: parts 3 to 8 give each frame the brief's slug; parts 1 and 2 give none, so the script makes it from the title. A narrow, 200 % or Studio phone frame is `screens/<slug>-320.png`, `-200.png` or `-390.png` on its base state's row; the naming rule lists only `-320` and `-200`, and the brief's own slugs add `-390` for Studio's and W03's frames at 390 points. 335 files. One replaces a frame, as the rule says for "a later frame of a state that already has one": part 8's F44, which the brief titled « W03 / Fiche / Résumé des avis » (slug `W03-fiche-resume-des-avis`), draws W03 / Fiche itself, the page with its reviews' summary, so it is `screens/W03-fiche.png`, replacing handoff 3's F12 (SHA-256 `b8e88347fc833d23…` before, `086170bb966fe40a…` now), which stays as it arrived in `claude-design/handoff-3/part-3/`. No other file existed.
- **Copied the delivered PNGs as they are,** each exactly twice its artboard (the script asserts it). Nothing in a frame was changed.
- **Marked the states** in `design/reference/INVENTORY.md`: the 314 rows `requested 4` are `received 4` (195 app, 119 web, the web lane's included, as `docs/MILESTONES.md`'s "Lanes" lets the design PR), each with its frame's file, key and part, and its 320, 200 % or 390 frame beside it; a note "F<k> of handoff 4's part <n> received" ends each row's notes, with "for the web lane to rebuild from" on the web lane's, or "to build from" on the six it hasn't built yet (S02 / Vocabulaire / Nouveau terme and Conflit, its Stage 2A slice 4's part b; S02 / Indexation's four, its slice 5). S02 / Vocabulaire and S02 / Vocabulaire / Terme, which the web lane's PR #222 built on `main` from part 2's F18, F19 and F22 while this PR was open, end "the frame the build above followed, for the web lane to compare it with"; `main` was merged in with both sides of their rows kept. W03 / Fiche is `received 4` too, its frame part 8's F44. M03 / Accès refusé (équipe) and (ventes) and M20 / Ajouter une boutique name the frame they used before. S02 / Proposition / échanges and S02 / Photo approuvée name part 7's reference frames R03 and R14, which draw them at 390. Two rows already `built` keep their status and gain a frame beside: S04 / Avis signalé (part 8's F26 at 390) and S05 / Demande (F35 at 390). No question is added to `docs/QUESTIONS.md` here: D2's goes in with the slice that builds M04 / Caissier, and the others follow a rule or a plan already written.
- **Counts** (`python3 tools/ci/inventory_counts.py`): 72 families and 703 states (472 app, 231 web, after `main`'s PR #222 added two new Studio states); 315 `received 4` (195 app, 120 web), none `requested 4`. `design/reference/screens/` holds 607 frames (567 states, 40 narrow, 200 % or 390-point frames).

## The files

Each delivered PNG, as it is in `design/reference/screens/` (width × height in pixels, at 2×), by part:

Part 1:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B05 / Analyse en cours | `screens/B05-analyse-en-cours.png` (780×1688) | `91c02501bd385509` |
| F02 | B05 / Question | `screens/B05-question.png` (780×1688) | `49c8915afd494ee6` |
| F03 | B05 / Corriger l'extraction | `screens/B05-corriger-l-extraction.png` (780×5198) | `9c8ecace2eab4952` |
| F04 | B05 / Analyse interrompue | `screens/B05-analyse-interrompue.png` (780×1688) | `9b580ad76513715b` |
| F05 | B05 / Remplir moi-même | `screens/B05-remplir-moi-meme.png` (780×2592) | `a9e21d024cfcd7f9` |
| F06 | B05 / Guidage indisponible | `screens/B05-guidage-indisponible.png` (780×2640) | `3bb1b86158f04948` |
| F07 | B05 / Session expirée | `screens/B05-session-expiree.png` (780×1688) | `7376a687e38aa6ed` |
| F08 | B05 / Reprise | `screens/B05-reprise.png` (780×1688) | `8d0cb6dce9711013` |
| F09 | B05 / Guidage · trop d’essais | `screens/B05-guidage-trop-d-essais.png` (780×1688) | `4444cac412b5dbbd` |
| F10 | B05 / Micro | `screens/B05-micro.png` (780×2624) | `86252f85ea424f3f` |
| F11 | B05 / Média refusé | `screens/B05-media-refuse.png` (780×1688) | `ad1cbe2ee311782a` |
| F12 | B05 / Consentement | `screens/B05-consentement.png` (780×1688) | `541aaef076043136` |
| F13 | B05 / Enregistrement | `screens/B05-enregistrement.png` (780×1688) | `31f617a75965381b` |
| F14 | B05 / Transcription en cours | `screens/B05-transcription-en-cours.png` (780×1688) | `d89ff07abceda476` |
| F15 | B05 / Transcription | `screens/B05-transcription.png` (780×1688) | `d363f116240eea43` |
| F16 | B05 / Parole pas claire | `screens/B05-parole-pas-claire.png` (780×1688) | `f3f497105791199c` |
| F17 | B05 / Enregistrement interrompu | `screens/B05-enregistrement-interrompu.png` (780×1688) | `5961813fccab7c22` |
| F18 | B05 / Transcription impossible | `screens/B05-transcription-impossible.png` (780×1688) | `4d551e8ba7d4da30` |
| F19 | B05 / Voix indisponible | `screens/B05-voix-indisponible.png` (780×1688) | `cdb248b887c2698b` |
| F20 | B29 / Transcription vocale | `screens/B29-transcription-vocale.png` (780×2602) | `51acd30df55cf170` |
| F21 | M07 / Recherche guidée | `screens/M07-recherche-guidee.png` (780×2628) | `f309a1c2055fd2ab` |
| F22 | M07 / Consentement | `screens/M07-consentement.png` (780×1688) | `8e2354f9af41ff6f` |
| F23 | M07 / Enregistrement | `screens/M07-enregistrement.png` (780×1688) | `51ca10a82e7f7d21` |
| F24 | M07 / Transcription | `screens/M07-transcription.png` (780×1688) | `26f4bbbc1f03943e` |
| F25 | M07 / Guidage indisponible | `screens/M07-guidage-indisponible.png` (780×2224) | `4ebe3498a47d4c00` |
| F26 | M06 / Décrire l'offre | `screens/M06-decrire-l-offre.png` (780×1688) | `4530fa68617308f1` |
| F27 | M06 / Offre préremplie | `screens/M06-offre-preremplie.png` (780×5624) | `79a9b6cb201ee517` |
| F28 | M06 / Explication | `screens/M06-explication.png` (780×1688) | `3a18a1e78f584e54` |
| F29 | M06 / Guidage indisponible | `screens/M06-guidage-indisponible.png` (780×3944) | `785a5259f542e1c7` |
| F30 | B05 / Corriger l'extraction / 320 | `screens/B05-corriger-l-extraction-320.png` (640×5290) | `8f8892afb9e7cc18` |
| F31 | B05 / Corriger l'extraction / 200 % | `screens/B05-corriger-l-extraction-200.png` (780×9740) | `b926921409eca20a` |
| F32 | B05 / Question / 200 % | `screens/B05-question-200.png` (780×2256) | `f85ebfb30f5df114` |
| F33 | B05 / Transcription / 200 % | `screens/B05-transcription-200.png` (780×1688) | `ef366a6e55e0891c` |
| F34 | M06 / Offre préremplie / 200 % | `screens/M06-offre-preremplie-200.png` (780×11036) | `4a3d7efb93d401c0` |

Part 2:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | S01 / Bureau / budget IA | `screens/S01-bureau-budget-ia.png` (2560×1600) | `093d5a2d1146ea26` |
| F02 | S14 / Interrupteurs / IA | `screens/S14-interrupteurs-ia.png` (2560×1600) | `d8e6ed7a7cb200ef` |
| F03 | S14 / Interrupteurs / IA / 390 | `screens/S14-interrupteurs-ia-390.png` (780×2934) | `c410d089b02db272` |
| F04 | S14 / Interrupteurs / IA / Aperçu | `screens/S14-interrupteurs-ia-apercu.png` (2560×1600) | `29e92e0435bc5f4b` |
| F05 | S14 / IA / Modèles et consignes | `screens/S14-ia-modeles-et-consignes.png` (2560×1600) | `ef5895deaba5ab86` |
| F06 | S14 / IA / Modèles et consignes / 390 | `screens/S14-ia-modeles-et-consignes-390.png` (780×2872) | `823556ded72e9461` |
| F07 | S14 / IA / Modèles et consignes / Adaptateur de test | `screens/S14-ia-modeles-et-consignes-adaptateur-de-test.png` (2560×1600) | `ab4dca14db477ad2` |
| F08 | S14 / IA / Budget | `screens/S14-ia-budget.png` (2560×1600) | `4ed3521186496627` |
| F09 | S14 / IA / Budget / 390 | `screens/S14-ia-budget-390.png` (780×2322) | `2588fe51f6e63ed0` |
| F10 | S14 / IA / Budget atteint | `screens/S14-ia-budget-atteint.png` (2560×1600) | `bc6c64c5f66ee78d` |
| F11 | S13 / IA / Vue d'ensemble | `screens/S13-ia-vue-d-ensemble.png` (2560×1600) | `0772828dbc02fd59` |
| F12 | S13 / IA / Vue d'ensemble / 390 | `screens/S13-ia-vue-d-ensemble-390.png` (780×8464) | `4a6b50736cbfb54f` |
| F13 | S13 / IA / Vue d'ensemble / Vide | `screens/S13-ia-vue-d-ensemble-vide.png` (2560×1600) | `22e0486b43ba0855` |
| F14 | S13 / Recherches sans résultat | `screens/S13-recherches-sans-resultat.png` (2560×1600) | `f50b84a35a58e3ce` |
| F15 | S13 / Recherches sans résultat / 390 | `screens/S13-recherches-sans-resultat-390.png` (780×2010) | `236e7dfed7c90cf0` |
| F16 | S13 / Recherches sans résultat / Vide | `screens/S13-recherches-sans-resultat-vide.png` (2560×1600) | `6be3ac29b94649c9` |
| F17 | S13 / Catalogue et demande | `screens/S13-catalogue-et-demande.png` (2560×1600) | `cbcbac5263f5b73d` |
| F18 | S02 / Vocabulaire | `screens/S02-vocabulaire.png` (2560×1600) | `8ffab55170304305` |
| F19 | S02 / Vocabulaire / 390 | `screens/S02-vocabulaire-390.png` (780×2716) | `b0939489f1107464` |
| F20 | S02 / Vocabulaire / Nouveau terme | `screens/S02-vocabulaire-nouveau-terme.png` (2560×1600) | `b575c827cf9b0846` |
| F21 | S02 / Vocabulaire / Conflit | `screens/S02-vocabulaire-conflit.png` (2560×1600) | `93e3bc3ebe9942b7` |
| F22 | S02 / Vocabulaire / Terme | `screens/S02-vocabulaire-terme.png` (2560×1600) | `50feb6684a4109ea` |
| F23 | S02 / Indexation | `screens/S02-indexation.png` (2560×1600) | `4a670144f86a6ac1` |
| F24 | S02 / Indexation / 390 | `screens/S02-indexation-390.png` (780×3054) | `c324e0693622a624` |
| F25 | S02 / Indexation / Échec | `screens/S02-indexation-echec.png` (2560×1600) | `c34fdc226390da1e` |
| F26 | S02 / Indexation / Suspendue | `screens/S02-indexation-suspendue.png` (2560×1600) | `72f71480274c91a3` |
| F27 | S02 / Entrée / Indexation | `screens/S02-entree-indexation.png` (2560×1600) | `281aef46147f35bd` |

Part 3:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B05 / Recherche invité | `screens/B05-recherche-invite.png` (780×3420) | `dd08c62a982c3434` |
| F02 | B05 / Aucun résultat invité | `screens/B05-aucun-resultat-invite.png` (780×1688) | `b4f8a73c2d76c3d8` |
| F03 | B05 / Chargement | `screens/B05-chargement.png` (780×1688) | `c977fcd005029040` |
| F04 | B05 / Erreur | `screens/B05-erreur.png` (780×1688) | `6281e25ee8fb9418` |
| F05 | B06 / Modèle | `screens/B06-modele.png` (780×5190) | `01e601e90be99246` |
| F06 | B06 / Taille à choisir | `screens/B06-taille-a-choisir.png` (780×5216) | `f2779c59e7d42f1f` |
| F07 | B06 / Photo envoyée | `screens/B06-photo-envoyee.png` (780×5430) | `ff41aaaef73cd1b7` |
| F08 | B06 / Photo en vérification | `screens/B06-photo-en-verification.png` (780×5666) | `767032e2cc4f1ece` |
| F09 | B06 / Invité | `screens/B06-invite.png` (780×4870) | `f99b767f499cd649` |
| F10 | B06 / Chargement | `screens/B06-chargement.png` (780×1688) | `7b836f4aeda0fd5d` |
| F11 | B06 / Erreur | `screens/B06-erreur.png` (780×1688) | `e37034bd5261a4c2` |
| F12 | B06 / Produit retiré | `screens/B06-produit-retire.png` (780×1688) | `f983fad1d67b99bc` |
| F13 | B06 / Coordonnées dans une suggestion | `screens/B06-coordonnees-suggestion.png` (780×2010) | `bbfa79e50867a210` |
| F14 | B06 / Suggestion à corriger | `screens/B06-suggestion-a-corriger.png` (780×1688) | `3804ecf22058c058` |
| F15 | B06 / Suggestion non confirmée | `screens/B06-suggestion-non-confirmee.png` (780×2066) | `e814c28be02a1d52` |
| F16 | B06 / Suggestion hors ligne | `screens/B06-suggestion-hors-ligne.png` (780×2018) | `f738e18cce87f175` |
| F17 | B06 / Suggestion · trop d’essais | `screens/B06-suggestion-trop-d-essais.png` (780×1834) | `87a2c865715f7f33` |
| F18 | B07 / Ajouter des zones | `screens/B07-ajouter-des-zones.png` (780×2194) | `8ffa9e103cfa93ca` |
| F19 | B07 / Comptage | `screens/B07-comptage.png` (780×1688) | `29a6de2b85a694c7` |
| F20 | B07 / Comptage · trop d’essais | `screens/B07-comptage-trop-d-essais.png` (780×1718) | `40a08750ab50d268` |
| F21 | B07 / Zone fermée | `screens/B07-zone-fermee.png` (780×2030) | `ce6113afb00c6115` |
| F22 | B07 / Publication impossible | `screens/B07-publication-impossible.png` (780×3006) | `d489e46f227fb45e` |
| F23 | B07 / Publication non confirmée | `screens/B07-publication-non-confirmee.png` (780×2958) | `950f2243febd6b03` |
| F24 | B07 / Trop d’essais | `screens/B07-trop-d-essais.png` (780×2702) | `cad0849ded13e115` |
| F25 | B09 / Trier | `screens/B09-trier.png` (780×1692) | `b0e975f73bf5c80d` |
| F26 | B09 / Comparer hors ligne | `screens/B09-comparer-hors-ligne.png` (780×3682) | `d599adc8cc45d251` |
| F27 | B09 / Décliner | `screens/B09-decliner.png` (780×1692) | `3691e18b4db79dca` |
| F28 | B09 / Offre déclinée | `screens/B09-offre-declinee.png` (780×2840) | `97f37bbfb37a6b62` |
| F29 | B09 / Offre introuvable | `screens/B09-offre-introuvable.png` (780×1688) | `2653888502ad3c2d` |
| F30 | B09 / Recherche réservée | `screens/B09-recherche-reservee.png` (780×3102) | `761c2dba9752c55c` |
| F31 | B09 / Conversation fermée | `screens/B09-conversation-fermee.png` (780×2068) | `98c30eefbbfdcfb1` |
| F32 | B09 / Message masqué | `screens/B09-conversation-message-masque.png` (780×2056) | `e32f406a6dccd57b` |
| F33 | B09 / Coordonnées dans un message | `screens/B09-conversation-coordonnees.png` (780×2500) | `197aaca3611e3c00` |
| F34 | B09 / Message non confirmé | `screens/B09-conversation-non-confirmee.png` (780×2612) | `5052005477d8b6df` |
| F35 | B09 / Conversation introuvable | `screens/B09-conversation-introuvable.png` (780×1688) | `60269eb024706a89` |
| F36 | B09 / Signaler un message | `screens/B09-conversation-signaler.png` (780×3636) | `41a4bd76060a3935` |
| F37 | B09 / Message signalé | `screens/B09-conversation-signale.png` (780×2452) | `629739208c408a98` |
| F38 | B09 / Signalement non confirmé | `screens/B09-conversation-signalement-non-confirme.png` (780×4000) | `18b7e4fa9be93faf` |
| F39 | B09 / Conversation sans offre | `screens/B09-conversation-sans-offre.png` (780×1850) | `68e1b693dfd84caa` |

Part 4:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B08 / Liste | `screens/B08-liste.png` (780×1688) | `bb8f80dd44999d4f` |
| F02 | B08 / Historique | `screens/B08-historique.png` (780×2164) | `740ef807b6cddddd` |
| F03 | B08 / Chargement | `screens/B08-chargement.png` (780×1688) | `d84943c67e3cb607` |
| F04 | B08 / Hors connexion | `screens/B08-hors-connexion.png` (780×1688) | `71b13dafab655520` |
| F05 | B08 / Détail hors connexion | `screens/B08-detail-hors-connexion.png` (780×2518) | `9a41a1179907497d` |
| F06 | B08 / Introuvable | `screens/B08-introuvable.png` (780×1688) | `7023ceb1bb6f3214` |
| F07 | B08 / Offres reçues | `screens/B08-offres-recues.png` (780×2074) | `dbf7efce2797edce` |
| F08 | B08 / Conversations | `screens/B08-conversations.png` (780×2806) | `84fdc18740d4a192` |
| F09 | B08 / Terminée | `screens/B08-terminee.png` (780×1688) | `3b439d6159c87f7d` |
| F10 | B08 / Retirée | `screens/B08-retiree.png` (780×1688) | `523f5b5dc526024b` |
| F11 | B08 / Produit plus proposé | `screens/B08-produit-plus-propose.png` (780×2234) | `6a631b0025a1a4d8` |
| F12 | B08 / Fermer | `screens/B08-fermer.png` (780×1688) | `df97f5de8d74d262` |
| F13 | B08 / Rouvrir une recherche terminée | `screens/B08-rouvrir-terminee.png` (780×1688) | `3fad3dea8f2e132a` |
| F14 | B08 / Rouverte après expiration | `screens/B08-rouverte-apres-expiration.png` (780×2630) | `4d666739e7236b7e` |
| F15 | B08 / Prolongée | `screens/B08-prolongee.png` (780×2398) | `982939d97e9a4413` |
| F16 | B08 / Ajouter des zones | `screens/B08-ajouter-des-zones.png` (780×1712) | `8da0d77ceb851bda` |
| F17 | B08 / Zones ajoutées | `screens/B08-zones-ajoutees.png` (780×1688) | `fd8ee5c519c470d2` |
| F18 | B08 / Aucune boutique maintenant | `screens/B08-aucune-boutique-maintenant.png` (780×1832) | `9170cfb025760b75` |
| F19 | B08 / Recherche changée | `screens/B08-recherche-changee.png` (780×2398) | `ed1611eb1fa2fd04` |
| F20 | B08 / Action non confirmée | `screens/B08-action-non-confirmee.png` (780×2526) | `09609dce4c827ecd` |
| F21 | B08 / Modifier | `screens/B08-modifier.png` (780×5336) | `3041f433136f90d8` |
| F22 | B08 / Abandonner les modifications | `screens/B08-abandonner-modifications.png` (780×1688) | `2b70523dbc1bad86` |
| F23 | B08 / Modification avec coordonnées | `screens/B08-modification-coordonnees.png` (780×3622) | `155c31976b490300` |
| F24 | B08 / Vérifier les modifications | `screens/B08-verifier-modifications.png` (780×3250) | `59a5784042d610ef` |
| F25 | B08 / Vérifier le budget | `screens/B08-verifier-budget.png` (780×1772) | `bd2f8f4cb971e726` |
| F26 | B08 / Recherche modifiée | `screens/B08-recherche-modifiee.png` (780×1688) | `3b04f3c7e807b27f` |
| F27 | B08 / Modification non confirmée | `screens/B08-modification-non-confirmee.png` (780×3638) | `6f3c0222c8458dfe` |
| F28 | B08 / Modification, recherche changée | `screens/B08-modification-recherche-changee.png` (780×3534) | `27db7cabeac8d94e` |
| F29 | B08 / Modification, recherche expirée | `screens/B08-modification-recherche-expiree.png` (780×3534) | `1dd1acecf6e8b923` |
| F30 | B08 / Modification impossible | `screens/B08-modification-impossible.png` (780×1688) | `45eb72a8e88e0ec4` |
| F31 | B08 / Modification sans boutique | `screens/B08-modification-sans-boutique.png` (780×3670) | `db5415eaa444bc09` |
| F32 | B08 / Modification · photo indisponible | `screens/B08-modification-photo-indisponible.png` (780×3822) | `8e6bcfcb4d3fdafa` |
| F33 | B08 / Modification, produit retiré | `screens/B08-modification-produit-retire.png` (780×1688) | `0c40a99a71465d8b` |
| F34 | B08 / Modifier, choisir le produit | `screens/B08-modifier-choisir-produit.png` (780×3766) | `a47021f9a15fb437` |
| F35 | B08 / Modifier, choisir le modèle | `screens/B08-modifier-choisir-modele.png` (780×2274) | `413cbbbc926bc234` |
| F36 | B08 / Vérifier le nouveau produit | `screens/B08-verifier-nouveau-produit.png` (780×3566) | `f5dfbadc244494bc` |
| F37 | B08 / Modification, nouveau produit retiré | `screens/B08-modification-nouveau-produit-retire.png` (780×3954) | `9620091b85c7b4fc` |
| F38 | B08 / Ma suggestion | `screens/B08-ma-suggestion.png` (780×2006) | `d61fe0e1f3b46daf` |
| F39 | B08 / Suggestion refusée | `screens/B08-suggestion-refusee.png` (780×1876) | `e21ff63683ddfd6f` |
| F40 | B08 / Réponse non confirmée | `screens/B08-reponse-non-confirmee.png` (780×2182) | `99ba7d468b3bf520` |
| F41 | B08 / Réponse · trop d’essais | `screens/B08-reponse-trop-d-essais.png` (780×1926) | `3af168a4462d9a6e` |
| F42 | B08 / Suggestion changée | `screens/B08-suggestion-changee.png` (780×1950) | `cfb34497332d998b` |
| F43 | B08 / Suggestion introuvable | `screens/B08-suggestion-introuvable.png` (780×1688) | `0bdedf64304f5138` |
| F44 | B08 / Suggestion hors ligne | `screens/B08-suggestion-hors-ligne.png` (780×2450) | `cf5ffb091c23f85c` |
| F45 | B08 / Suggestions non lues | `screens/B08-suggestions-non-lues.png` (780×1688) | `6bf75bc1e33d65fb` |

Part 5:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B22 / Ma réservation | `screens/B22-ma-reservation.png` (780×1822) | `45e9a7feff820e8a` |
| F02 | B22 / Annuler | `screens/B22-annuler.png` (780×1888) | `49bece964eda83ba` |
| F03 | B22 / Non confirmée | `screens/B22-non-confirmee.png` (780×2172) | `3b28246dc0928b40` |
| F04 | B22 / Introuvable | `screens/B22-introuvable.png` (780×1688) | `39b9c88e07c257a3` |
| F05 | B22 / Historique des réservations | `screens/B22-mes-reservations-historique.png` (780×2598) | `8ba7c92884731231` |
| F06 | B22 / Réservations hors ligne | `screens/B22-mes-reservations-hors-ligne.png` (780×1708) | `c04825d9d5bc0160` |
| F07 | B23 / Nouveau code | `screens/B23-nouveau-code.png` (780×2768) | `9cdbd58e65f2926b` |
| F08 | B23 / Nouveau code non confirmé | `screens/B23-nouveau-code-non-confirme.png` (780×2646) | `5b5efb679abe79e0` |
| F09 | B23 / Annulée | `screens/B23-annulee.png` (780×1688) | `664e5dee73dc14a5` |
| F10 | B23 / Introuvable | `screens/B23-introuvable.png` (780×1688) | `99fd254dd3c75457` |
| F11 | B24 / Payé avec frais | `screens/B24-paye-avec-frais.png` (780×4084) | `0829b371dd102fbd` |
| F12 | B24 / Avis à publier | `screens/B24-avis-a-publier.png` (780×4012) | `db916ad2b634ee61` |
| F13 | B24 / Avis refusé | `screens/B24-avis-refuse.png` (780×4068) | `6cb06aec59a97547` |
| F14 | B24 / Avis non confirmé | `screens/B24-avis-non-confirme.png` (780×4192) | `3cc4c018d50330a1` |
| F15 | B24 / Avis masqué | `screens/B24-avis-masque.png` (780×2902) | `4747f1b623e9793f` |
| F16 | B24 / Avis avec réponse | `screens/B24-avis-reponse.png` (780×3066) | `8616ee3c66f2ae3e` |
| F17 | B24 / Sans avis | `screens/B24-sans-avis.png` (780×1948) | `3047bea7524ec807` |
| F18 | B24 / Chargement | `screens/B24-chargement.png` (780×1688) | `679d0afb5b8b8684` |
| F19 | B24 / Hors connexion | `screens/B24-hors-connexion.png` (780×1688) | `e5cf775eedf52ead` |
| F20 | B24 / Hors connexion, lu | `screens/B24-hors-connexion-lu.png` (780×4568) | `dbce0a016d433b5c` |
| F21 | B24 / Erreur | `screens/B24-erreur.png` (780×1688) | `209e3cddea72d4b4` |
| F22 | B24 / Introuvable | `screens/B24-introuvable.png` (780×1688) | `9c380c5e2e7038ae` |
| F23 | B03 / Hors ligne | `screens/B03-hors-ligne.png` (780×1688) | `09724b199babd64e` |
| F24 | B29 / Modifier mes zones | `screens/B29-modifier-mes-zones.png` (780×2248) | `5430b6d6cfb12e64` |
| F25 | B29 / Zone archivée | `screens/B29-zone-archivee.png` (780×1760) | `fa7501731563b634` |
| F26 | B29 / Zones d'invité | `screens/B29-zones-invite.png` (780×1688) | `dedc4dc11740995f` |
| F27 | B29 / Hors connexion | `screens/B29-hors-connexion.png` (780×2124) | `f62b50b686111fcc` |

Part 6:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | M01 / Photo refusée | `screens/M01-photo-refusee.png` (780×2292) | `9a84b06803913644` |
| F02 | M01 / Pièces demandées | `screens/M01-pieces-demandees.png` (780×3092) | `861eced435e3f79f` |
| F03 | M01 / Dossier incomplet · pièces | `screens/M01-dossier-incomplet-pieces.png` (780×1844) | `80cf43fd9addf580` |
| F04 | M02 / Informations demandées · envoi | `screens/M02-informations-demandees-envoi.png` (780×2004) | `25323cab071d7141` |
| F05 | M03 / Garder les brouillons | `screens/M03-garder-les-brouillons.png` (780×1688) | `02c931b7762acac2` |
| F06 | M03 / Accès refusé (demandes) | `screens/M03-acces-refuse-demandes.png` (780×1688) | `62d09e987f2d499e` |
| F07 | M03 / Accès refusé (équipe) | `screens/M03-acces-refuse-equipe.png` (780×1688) | `6e866d7ca7f45ff3` |
| F08 | M03 / Accès refusé (ventes) | `screens/M03-acces-refuse-ventes.png` (780×1688) | `dab4ad1f9fad57aa` |
| F09 | M05 / Liste · états | `screens/M05-liste-etats.png` (780×3624) | `d0784301af579e07` |
| F10 | M05 / Liste hors ligne | `screens/M05-liste-hors-ligne.png` (780×2238) | `58490ec4df57ae08` |
| F11 | M05 / En pause | `screens/M05-en-pause.png` (780×1984) | `3d4efa61576fcf84` |
| F12 | M05 / Demande introuvable | `screens/M05-demande-introuvable.png` (780×1688) | `4c88fac08e949f7f` |
| F13 | M06 / Rédaction · erreurs | `screens/M06-redaction-erreurs.png` (780×3814) | `69c55817c51f63ad` |
| F14 | M06 / Offre envoyée | `screens/M06-offre-envoyee.png` (780×2260) | `1e97a8ecfa3c2fca` |
| F15 | M06 / Retrait à confirmer | `screens/M06-retrait-a-confirmer.png` (780×2166) | `036d61572db32559` |
| F16 | M06 / Offre retirée | `screens/M06-offre-retiree.png` (780×2060) | `358914b04db32afd` |
| F17 | M06 / Offre expirée | `screens/M06-offre-expiree.png` (780×2148) | `9ccf4469634b84bb` |
| F18 | M06 / Offres | `screens/M06-offres.png` (780×2800) | `423b4e7af887e0ca` |
| F19 | M06 / Conversation fermée | `screens/M06-conversation-fermee.png` (780×1812) | `db597d1c602618ff` |
| F20 | M06 / Signaler un message | `screens/M06-conversation-signaler.png` (780×3104) | `a82e5592b099aa91` |
| F21 | M06 / Signalement non confirmé | `screens/M06-conversation-signalement-non-confirme.png` (780×3468) | `bd3632186c2a89ff` |
| F22 | M06 / Conversation sans offre | `screens/M06-conversation-sans-offre.png` (780×1932) | `75ee181e8cabbd05` |
| F23 | M07 / Catalogue partagé | `screens/M07-catalogue-partage.png` (780×2920) | `115f2791fdb0f54a` |
| F24 | M07 / Ma proposition | `screens/M07-ma-proposition.png` (780×2728) | `c881ee9c947a20f9` |
| F25 | M07 / Proposition non enregistrée | `screens/M07-proposition-non-enregistree.png` (780×2162) | `b5145e16f8321081` |
| F26 | M07 / Proposition rejetée | `screens/M07-proposition-rejetee.png` (780×2338) | `77f635724ca955f7` |
| F27 | M07 / Proposition retirée | `screens/M07-proposition-retiree.png` (780×2038) | `9066b96ff19a32a7` |
| F28 | M07 / Retirer la proposition | `screens/M07-retirer-proposition.png` (780×1688) | `df0611bab0825c8c` |
| F29 | M11 / Stock | `screens/M11-stock.png` (780×1688) | `4a166ad92704cd48` |
| F30 | M11 / Hors connexion | `screens/M11-hors-connexion.png` (780×3064) | `d41ac1f452392d55` |
| F31 | M11 / Référence fusionnée | `screens/M11-reference-fusionnee.png` (780×1736) | `146fdb7238e44c5b` |
| F32 | M11 / Comptage · état | `screens/M11-comptage-etat.png` (780×1688) | `cbf63711aca17804` |
| F33 | M11 / Stock · manquant | `screens/M11-stock-manquant.png` (780×1688) | `0f53d60a9fba1b47` |
| F34 | M11 / Historique · manquant | `screens/M11-historique-manquant.png` (780×2606) | `3a8dea1f73f9a614` |
| F35 | M12 / Dossier et écart | `screens/M12-dossier-et-ecart.png` (780×3434) | `63a67bc3b06a6d87` |
| F36 | M12 / Hors ligne | `screens/M12-hors-ligne.png` (780×2414) | `35548fd401639d41` |
| F37 | M12 / Échec | `screens/M12-echec.png` (780×1688) | `e4b4d16296d71cba` |
| F38 | M12 / Introuvable | `screens/M12-introuvable.png` (780×1688) | `4bcffae4c055c240` |
| F39 | M17 / Comptoir | `screens/M17-comptoir.png` (780×1688) | `f8bbcb0d1a6a7978` |
| F40 | M17 / Retrait / Remise confirmée | `screens/M17-retrait-remise-confirmee.png` (780×1688) | `6a05128557772d23` |
| F41 | M17 / Retrait / Montant modifié | `screens/M17-retrait-montant-modifie.png` (780×2138) | `0e33b5e06413c6a8` |
| F42 | M17 / Retrait / Remise suspendue | `screens/M17-retrait-remise-suspendue.png` (780×1688) | `561c8f786974f32f` |
| F43 | M17 / Retrait / Trop d’essais | `screens/M17-retrait-trop-d-essais.png` (780×2090) | `af67108ee4119531` |
| F44 | M17 / Retrait / Introuvable | `screens/M17-retrait-introuvable.png` (780×1688) | `9126b4547fe8716a` |
| F45 | M20 / Aucune entreprise | `screens/M20-aucune-entreprise.png` (780×1688) | `6346d4c6ecfba89e` |
| F46 | M20 / Entreprise sur ce téléphone | `screens/M20-entreprise-sur-ce-telephone.png` (780×1688) | `9c7e2209313e57dd` |
| F47 | M20 / Fiche hors connexion | `screens/M20-fiche-hors-connexion.png` (780×2060) | `046f413a21c11466` |
| F48 | M20 / Aperçu restreint | `screens/M20-apercu-restreint.png` (780×1830) | `58b80977db3588a6` |
| F49 | M20 / Ajouter une boutique | `screens/M20-ajouter-une-boutique.png` (780×2060) | `ecde3f3890acafbe` |
| F50 | M20 / Invitation en attente | `screens/M20-invitation-en-attente.png` (780×1688) | `cc2873130c8d41a8` |
| F51 | M21 / Équipe | `screens/M21-equipe.png` (780×1768) | `3af6f9d45c970753` |
| F52 | M21 / Invitation enregistrée | `screens/M21-invitation-enregistree.png` (780×1688) | `e0bd381c92b6ebfd` |
| F53 | M21 / Retirer l’accès | `screens/M21-retirer-l-acces.png` (780×1688) | `c8f092d5c8ddd93e` |
| F54 | M21 / Droits · accès retiré | `screens/M21-droits-acces-retire.png` (780×1688) | `d709a543cc7e4cbb` |
| F55 | M21 / Invitation retirée | `screens/M21-invitation-retiree.png` (780×1688) | `664186cc24f11c98` |

Part 7:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | S02 / Proposition / échanges | `screens/S02-proposition-echanges.png` (2560×2982) | `b354d5631bd11312` |
| F02 | S02 / Proposition / sans consentement | `screens/S02-proposition-sans-consentement.png` (2560×2922) | `ca0219fce2882408` |
| F03 | S02 / Proposition / en attente de la boutique | `screens/S02-proposition-en-attente-de-la-boutique.png` (2560×2594) | `9d44848e9160bd35` |
| F04 | S02 / Proposition retirée | `screens/S02-proposition-retiree.png` (2560×2982) | `d6a586eb73f090bc` |
| F05 | S02 / Proposition approuvée / non inscrite | `screens/S02-proposition-non-inscrite.png` (2560×2506) | `09d9f0f81755e11e` |
| F06 | S02 / Proposition / sans version | `screens/S02-proposition-sans-version.png` (2560×2122) | `b1d0bdabba60424a` |
| F07 | S02 / Approbation | `screens/S02-approbation.png` (2560×2886) | `d8de084616167425` |
| F08 | S02 / Approbation / variante préparée | `screens/S02-approbation-preparee.png` (2560×2976) | `e1b3cd210cdd8a06` |
| F09 | S02 / Demande envoyée | `screens/S02-demande-envoyee.png` (2560×1600) | `9ab2175d10c9fc36` |
| F10 | S02 / Version modifiée | `screens/S02-version-modifiee.png` (2560×3060) | `a7096ad3b34c5170` |
| F11 | S02 / Variante refusée | `screens/S02-variante-refusee.png` (2560×2990) | `65573b1f7e34dd1e` |
| F12 | S02 / Nouvelle variante / Famille | `screens/S02-nouvelle-variante-famille.png` (2560×1958) | `9d6263f0fabc5768` |
| F13 | S02 / Nouvelle variante / Proposition | `screens/S02-nouvelle-variante-proposition.png` (2560×3810) | `04a35c3184239b73` |
| F14 | S02 / Variante / Proposition | `screens/S02-variante-proposition.png` (2560×3168) | `dbbf508d3559fd2c` |
| F15 | S02 / Suggestion | `screens/S02-suggestion.png` (2560×1868) | `540822f5a0e54a71` |
| F16 | S02 / Suggestion résolue | `screens/S02-suggestion-resolue.png` (2560×1868) | `7d5f213a9ead49a3` |
| F17 | S02 / Suggestion / Résolution | `screens/S02-suggestion-resolution.png` (2560×3144) | `552bc177795b7cd7` |
| F18 | S02 / Suggestion / Précision | `screens/S02-suggestion-precision.png` (2560×1910) | `c80fc1a50acd2489` |
| F19 | S02 / Suggestion / Refus | `screens/S02-suggestion-refus.png` (2560×1600) | `b15695dbb1ecc66e` |
| F20 | S02 / Suggestion / Décision enregistrée | `screens/S02-suggestion-decision-enregistree.png` (2560×1600) | `69ba9319056a3198` |
| F21 | S02 / Suggestion modifiée | `screens/S02-suggestion-modifiee.png` (2560×2108) | `f56ad18b0841000c` |
| F22 | S02 / Suggestion déjà décidée | `screens/S02-suggestion-deja-decidee.png` (2560×1610) | `49da4a479be0e590` |
| F23 | S02 / Nouvelle famille | `screens/S02-nouvelle-famille.png` (2560×2342) | `bd9ebceee725f282` |
| F24 | S02 / Nouvelle variante | `screens/S02-nouvelle-variante.png` (2560×3314) | `acf472b44819b1c2` |
| F25 | S02 / Brouillon enregistré | `screens/S02-brouillon-enregistre.png` (2560×3520) | `a0940e150f5e7e7d` |
| F26 | S02 / Champ refusé | `screens/S02-champ-refuse.png` (2560×3520) | `f8ba6e637d36592e` |
| F27 | S02 / Modifiée entre-temps | `screens/S02-modifiee-entre-temps.png` (2560×3520) | `c6cfbb86aaba3b02` |
| F28 | S02 / Publication / déjà au catalogue | `screens/S02-publication-deja-au-catalogue.png` (2560×2366) | `ce2b52fef37e141d` |
| F29 | S02 / Publication / nom refusé | `screens/S02-publication-nom-refuse.png` (2560×1610) | `d3aea7ed49276ac1` |
| F30 | S02 / Vérifications changées | `screens/S02-verifications-changees.png` (2560×2206) | `6e3faedebb35fdc3` |
| F31 | S02 / Archivage périmé | `screens/S02-archivage-perime.png` (2560×1798) | `fe8a2f670a64cbfd` |
| F32 | S02 / Entrée archivée | `screens/S02-entree-archivee.png` (2560×1600) | `eda252393bc0a33e` |
| F33 | S02 / Archivage sans réponse | `screens/S02-archivage-sans-reponse.png` (2560×1798) | `3ebe1fdc7dcd85a5` |
| F34 | S02 / Archivage aperçu indisponible | `screens/S02-archivage-apercu-indisponible.png` (2560×1794) | `cb40c9661c82936f` |
| F35 | S02 / Archivage impossible | `screens/S02-archivage-impossible.png` (2560×1600) | `d61d7508921f6394` |
| F36 | S02 / Brouillon du schéma | `screens/S02-schema-brouillon.png` (2560×4338) | `16e06d7cccb8b356` |
| F37 | S02 / Schéma champ refusé | `screens/S02-schema-champ-refuse.png` (2560×4010) | `6b3b5fb5d7bed2cd` |
| F38 | S02 / Schéma modifié entre-temps | `screens/S02-schema-modifie-entre-temps.png` (2560×4786) | `84a637f75839378c` |
| F39 | S02 / Schéma sans réponse | `screens/S02-schema-sans-reponse.png` (2560×4338) | `62136bf4af8203ab` |
| F40 | S02 / Schéma déjà publié | `screens/S02-schema-deja-publie.png` (2560×1714) | `cc165a9e059677c5` |
| F41 | S02 / Nouvelle catégorie | `screens/S02-nouvelle-categorie.png` (2560×1600) | `aa1baa93a41e7139` |
| F42 | S02 / Arbre vide | `screens/S02-schemas-vide.png` (2560×1600) | `a5a47e319d9d94f4` |
| F43 | S02 / Nouveau type de boutique | `screens/S02-nouveau-type.png` (2560×1790) | `699ede64783f74cc` |
| F44 | S02 / Photothèque / vide | `screens/S02-phototheque-vide.png` (2560×1600) | `696841927d26e171` |
| F45 | S02 / Photothèque / aucun résultat | `screens/S02-phototheque-aucun-resultat.png` (2560×1600) | `9af1a71e3d860ca5` |
| F46 | S02 / Ajouter une photo | `screens/S02-ajouter-une-photo.png` (2560×1600) | `d089e8d113356efe` |
| F47 | S02 / Ajouter une photo / interrompue | `screens/S02-ajouter-une-photo-interrompue.png` (2560×1600) | `dc22c4d896c2a70b` |
| F48 | S02 / Photo / vérification | `screens/S02-photo-verification.png` (2560×1600) | `098786fa04f9bd30` |
| F49 | S02 / Photo / fichier refusé | `screens/S02-photo-fichier-refuse.png` (2560×1600) | `9b7fb841f78a6c97` |
| F50 | S02 / Photo approuvée | `screens/S02-photo-approuvee.png` (2560×2098) | `388200c47d416ecc` |
| F51 | S02 / Photo refusée | `screens/S02-photo-refusee.png` (2560×2058) | `e800ed40332c556e` |
| F52 | S02 / Photo retirée / fiche | `screens/S02-photo-retiree-fiche.png` (2560×2058) | `06e1a919833a5978` |
| F53 | S02 / Approbation d'une photo / conflit | `screens/S02-approbation-d-une-photo-conflit.png` (2560×2482) | `02b8943c08893174` |
| F54 | S02 / Approbation d'une photo / original indisponible | `screens/S02-photo-original-indisponible.png` (2560×1600) | `4db3832271a82a72` |
| F55 | S02 / Retirer une image | `screens/S02-retirer-une-image.png` (2560×2510) | `b46781d8ea9d568a` |
| F56 | S02 / Retirer une image / sans réponse | `screens/S02-retrait-sans-reponse.png` (2560×2818) | `ac06edaa48ed2203` |
| F57 | S02 / Retirer une image / remplacement refusé | `screens/S02-retrait-remplacement-refuse.png` (2560×2166) | `7eaba5a2bcf8f735` |
| F58 | S02 / Image déjà retirée | `screens/S02-image-deja-retiree.png` (2560×1600) | `456ff3bdb4f7ae2e` |
| F59 | S02 / Variante / image | `screens/S02-variante-image.png` (2560×2878) | `c2faf66e41f9232e` |

Part 8:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | S01 / Bureau / files de Litiges | `screens/S01-bureau-files-litiges.png` (2560×1908) | `ceb43e91242f05f5` |
| F02 | S01 / Bureau / files de Litiges / 320 | `screens/S01-bureau-files-litiges-320.png` (640×4190) | `cb32c5168b2b5cf4` |
| F03 | S01 / Bureau / files de Litiges / 200 % | `screens/S01-bureau-files-litiges-200.png` (780×7142) | `e007b5b01430588e` |
| F04 | S04 / Accès terminé | `screens/S04-acces-termine.png` (2560×1600) | `77586263679c8495` |
| F05 | S04 / Suppression | `screens/S04-suppression.png` (2560×1698) | `f84e0018c4c8df90` |
| F06 | S04 / Recherche masquée / limite atteinte | `screens/S04-recherche-limitee.png` (2560×1600) | `9ead3cfec517a9ae` |
| F07 | S04 / Motif d'accès / propre compte | `screens/S04-motif-propre-compte.png` (2560×1600) | `1c4fa9e7802d9c1d` |
| F08 | S04 / Motif d'accès / propre compte / dossier | `screens/S04-motif-propre-compte-dossier.png` (2560×1600) | `8cc6c3a2e36c1da5` |
| F09 | S04 / Dossiers | `screens/S04-dossiers.png` (2560×2000) | `0fd27ddcdd6175a8` |
| F10 | S04 / Dossiers / vide | `screens/S04-dossiers-vide.png` (2560×1600) | `1fa00191674e2822` |
| F11 | S04 / Dossiers / aucun résultat | `screens/S04-dossiers-aucun-resultat.png` (2560×1600) | `8277389995f3429c` |
| F12 | S04 / Dossier | `screens/S04-dossier.png` (2560×4672) | `690db7f62e02ee5b` |
| F13 | S04 / Dossier / 390 | `screens/S04-dossier-390.png` (780×8384) | `1f810665b3931a22` |
| F14 | S04 / Dossier / support | `screens/S04-dossier-support.png` (2560×4672) | `982e09e192b09816` |
| F15 | S04 / Dossier / ouvert par l'équipe | `screens/S04-dossier-ouvert-par-l-equipe.png` (2560×3062) | `0849e91019b9e186` |
| F16 | S04 / Dossier / résolu | `screens/S04-dossier-resolu.png` (2560×5630) | `d115f0843ffd441a` |
| F17 | S04 / Dossier / recours | `screens/S04-dossier-recours.png` (2560×6364) | `82ad1f0e60816187` |
| F18 | S04 / Dossier / a changé | `screens/S04-dossier-a-change.png` (2560×5212) | `4d49a0becb79bca0` |
| F19 | S04 / Dossier / action peut-être faite | `screens/S04-dossier-action-peut-etre-faite.png` (2560×4916) | `6478d844d87657ce` |
| F20 | S04 / Dossier / action refusée | `screens/S04-dossier-action-refusee.png` (2560×4672) | `5675b6f19ad67041` |
| F21 | S04 / Dossier / introuvable après une action | `screens/S04-dossier-introuvable-action.png` (2560×1600) | `b7a14d8b61f742e3` |
| F22 | S04 / Avis signalé / décidé | `screens/S04-avis-signale-decide.png` (2560×1814) | `519273089a273d2f` |
| F23 | S04 / Avis signalé / support | `screens/S04-avis-signale-support.png` (2560×1600) | `53fca7efcde35138` |
| F24 | S04 / Avis signalé / déjà décidé | `screens/S04-avis-signale-deja-decide.png` (2560×2158) | `740a75bd65efb5bf` |
| F25 | S04 / Avis signalé / décision peut-être enregistrée | `screens/S04-avis-signale-decision-peut-etre-enregistree.png` (2560×2674) | `bf2d9d915addd66d` |
| F26 | S04 / Avis signalé / 390 | `screens/S04-avis-signale-390.png` (780×3582) | `1c04f1a5b1f6e770` |
| F27 | S04 / Messages signalés | `screens/S04-messages-signales.png` (2560×1654) | `883220108f7c47a0` |
| F28 | S04 / Messages signalés / vide | `screens/S04-messages-signales-vide.png` (2560×1600) | `1259e45a79fa4538` |
| F29 | S04 / Message signalé | `screens/S04-message-signale.png` (2560×2254) | `331e5d157f7c92e4` |
| F30 | S04 / Message signalé / 390 | `screens/S04-message-signale-390.png` (780×3322) | `787b05d4795509b6` |
| F31 | S04 / Message signalé / décidé | `screens/S04-message-signale-decide.png` (2560×1600) | `b860cd8f2f7dd46e` |
| F32 | S04 / Message signalé / décision peut-être enregistrée | `screens/S04-message-signale-peut-etre-enregistree.png` (2560×2562) | `7ef8f32ba0a99b13` |
| F33 | S04 / Message signalé / support | `screens/S04-message-signale-support.png` (2560×1600) | `0906af0e1d16c4ba` |
| F34 | S05 / Demande / dossier | `screens/S05-demande-dossier.png` (2560×3296) | `f49edc2394a1cc18` |
| F35 | S05 / Demande / 390 | `screens/S05-demande-390.png` (780×4018) | `5e3321110efcc82f` |
| F36 | S05 / Demande / classement | `screens/S05-demande-classement.png` (2560×2066) | `f5471b3bfb926f46` |
| F37 | S05 / Décision enregistrée / classement | `screens/S05-decision-enregistree-classement.png` (2560×1600) | `d807af4cacfd9480` |
| F38 | S05 / Demande / retrait peut-être fait | `screens/S05-demande-retrait-sans-reponse.png` (2560×2180) | `3cdea1f0aa0f21fa` |
| F39 | S05 / Demande / aperçu périmé | `screens/S05-demande-apercu-perime.png` (2560×2424) | `f62822f4ce718049` |
| F40 | S05 / Demande / changée | `screens/S05-demande-changee.png` (2560×2310) | `5a1fb48bdbfe6d14` |
| F41 | S05 / Demande / support | `screens/S05-demande-support.png` (2560×3296) | `8f7f05c10943cddf` |
| F42 | S05 / Demande / retirée | `screens/S05-demande-retiree.png` (2560×3648) | `2646d5134ab07c43` |
| F43 | S05 / Demande / rien à décider | `screens/S05-demande-rien-a-decider.png` (2560×3648) | `3016718cba84330c` |
| F44 | W03 / Fiche / Résumé des avis | `screens/W03-fiche.png` (780×5328) | `086170bb966fe40a` |
| F45 | W03 / Photos | `screens/W03-photos.png` (780×6936) | `d66d7ee9e4cb2631` |
| F46 | W03 / Photos / 320 | `screens/W03-photos-320.png` (640×6646) | `99d331d9681525de` |
| F47 | W03 / Photos / 200 % | `screens/W03-photos-200.png` (780×12200) | `f81722fb2e0729da` |
| F48 | W03 / Avis indisponibles | `screens/W03-avis-indisponibles.png` (780×3308) | `1e99c3b216ce0dbb` |
| F49 | W03 / Service indisponible | `screens/W03-indisponible.png` (780×1688) | `ef40008dab7e7e34` |

## The naming script

Run from the repository's root, after unpacking; it writes the list of what it placed (part, key, title, file, size, SHA-256), which made the tables above.

```python
# Run from the repository's root: copies each frame of handoff 4's eight parts into
# design/reference/screens/ under its slug, unchanged, and lists what it placed.
import hashlib, json, re, shutil, struct, sys, unicodedata

def slugify(title):  # docs/DESIGN-HANDOFF.md's naming rule, for parts 1 and 2 (no slug in their manifests)
    screen, _, rest = title.partition(" / ")
    suffix = ""
    for end, mark in ((" / 200 %", "-200"), (" / 320", "-320"), (" / 390", "-390")):
        if rest.endswith(end):
            rest, suffix = rest[: -len(end)], mark
    text = unicodedata.normalize("NFKD", rest)
    text = "".join(c for c in text if not unicodedata.combining(c)).lower()
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return screen + ("-" + text if text else "") + suffix

def dims(path):
    with open(path, "rb") as f:
        return struct.unpack(">II", f.read(24)[16:24])

# Part 8's F44, titled "W03 / Fiche / Résumé des avis", draws W03 / Fiche itself: it takes the state's name.
STATE = {"W03-fiche-resume-des-avis": "W03-fiche"}

placed = []
for part in range(1, 9):
    base = f"design/reference/claude-design/handoff-4/part-{part}/"
    for board in json.load(open(base + "manifest.json"))["artboards"]:
        slug = board.get("slug") or slugify(board["title"])  # parts 3 to 8 carry the brief's slug
        slug = STATE.get(slug, slug)
        src = base + board["png"]
        width, height = dims(src)
        assert (width, height) == (board["width"] * 2, board["height"] * 2), (src, width, height)
        dst = f"design/reference/screens/{slug}.png"
        shutil.copyfile(src, dst)
        digest = hashlib.sha256(open(dst, "rb").read()).hexdigest()
        placed.append((part, board["key"], board["title"], dst, width, height, digest))
json.dump(placed, open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/placed-4.json", "w"), ensure_ascii=False, indent=0)
print(len(placed))
```
