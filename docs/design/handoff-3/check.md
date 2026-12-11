# Handoff 3: the check of Claude Design's delivery

Checked by the app lane on 11 December 2026, against `docs/design/handoff-3/brief.md` as revised on `main` by PR #89 (revision 1, `d081633`) and `docs/DESIGN-HANDOFF.md`, in this design PR, `app/st2-handoff-3` (`docs/plans/stage-2-app.md` slice 11), which brings the three parts into the repository. It rebuilds no screen: each state is rebuilt from its frame by the slice that builds its screen (the app lane's slices 3 to 10; the web lane's Stage 2 slices for Studio and W03). Part 3's frames are the web lane's to build from.

## The files

The founder attached the three exports in the app thread on 11 December 2026 at 03:10 UTC. Each is kept as it arrived, outside the repository, in the project's `design/handoff-3/delivery/` folder, and unpacked as it arrived into `design/reference/claude-design/handoff-3/part-1/`, `part-2/` and `part-3/` by this PR.

| Part | File | SHA-256 | Size | Entries | Unpacked |
|---|---|---|---|---|---|
| 1, the buyer | `Mon_Bro_Design_Handoff_3_Part_1_Catalog.zip` | `98ab5a7109afb1e9f3cc0afe9c459ff114314b3cd97c73377b483381ee688f21` | 17.0 MB | 149 | 21.9 MB |
| 2, Espace Pro | `Mon_Bro_Design_Handoff_3_Part_2_Catalog.zip` | `92810ba784b3ff0d495f95242e7629421645a8796d1dcfea9d98d9b10be7aaa1` | 10.2 MB | 99 | 13.4 MB |
| 3, Studio and W03 | `Mon_Bro_Design_Handoff_3_Part_3_Catalog.zip` | `55532af27ce50611419fbb985039f94dc7a03b314222eba0f9bf1eb298705232` | 12.6 MB | 105 | 16.7 MB |

- No links, absolute paths, climbing paths or `.git` in any of them, so nothing was skipped. Each folder holds as many files as its zip has entries, and `diff -r` against a second unpacking outside the repository finds no difference.
- What each part holds:
    - `index.html` and `manifest.json`: the artboards, each with its key, title, size, PNG, HTML, PDF page, where Android's Back goes, and its text scale; the reference date (2 December 2026) and time zone;
    - `LIRE-MOI.md` and `notes.html`: the answers to the part's questions, the demo data, the variants not drawn, and the rules applied;
    - `brief.txt`: the part's paste block, the same text as the project's `handoff-3-r1-part-<n>-paste-this.txt` apart from its line endings (CRLF);
    - `source-manifest.json` and `sources/`: the eleven repository files it was built from (the five specifications, `docs/INVARIANTS.md`, `docs/QUESTIONS.md`, the brand's `mon_bro.json` and three logo SVGs), each at the blob `main` holds at `d081633` (11 of 11 match), with copies of the documents (parts 2 and 3's byte for byte; part 1's eight each end with one more newline than `main`'s);
    - `qa-summary.json`: Claude Design's own checks (frames, order, scale, native PDF text, fonts, 48-point targets, no new token);
    - the PDF (`Mon_Bro_Handoff_3_Part_<n>_Catalog.pdf`): one page per frame (63, 38 and 41), native text, only Source Sans 3 Regular, Semibold and Bold embedded;
    - `editable/`: one HTML file per frame and their shared `style.css`;
    - `png/frames/`: one PNG per frame at 2×;
    - `fixtures.json`: the demo data;
    - `fonts/`: Source Sans 3 Regular, Semibold and Bold, with `OFL.txt`.
- No token was added, so there's no extra JSON.

## What was checked

1. **Every frame the brief names is there:** 63, 38 and 41 of 63, 38 and 41, titled exactly as the brief and in its order (script compare of each `manifest.json` with the brief's lists: 0 mismatches), keys F01 onwards in each part.
2. **Sizes.** Every PNG is exactly twice its artboard (0 mismatches of 142).
    - Part 1: 59 phone frames at 390 and text scale 1; F60 (B06 / Étape 1), F61 (B09 / Offre) and F63 (B23 / Prêt à retirer) at 200 % text; F62 (B23 / Prêt à retirer) at 320.
    - Part 2: 36 at 390; F37 (M17 / Retrait / Acquittement) and F38 (M07 / Recherche) at 200 %.
    - Part 3: Studio's 37 desk frames at 1280 × 800; W03's four (F12 to F15) at 390.
    - Full-length heights where the page scrolls (part 1's F60 3763 points, F63 2697). Every phone frame marks where Android's Back goes; W03's web pages and Studio's desk frames have none to mark.
3. **Brand.** Every colour in the HTML is a token of `design/reference/brand/tokens/mon_bro.json`, or forest at a low alpha (`#14533C1A` to `#14533C38`) for borders, rules and the loading skeleton, as handoffs 0 to 2 did (`apps/mobile/src/ui/theme.ts` `hairline`), or white at 27 % (`#ffffff45`), as in handoffs 1 and 2. The wordmark and the B are the brand's SVG paths.
4. **Type.** Only Source Sans 3, with `font-variant-numeric: tabular-nums` in `style.css`.
5. **No photographs, nothing fetched.** No `<img>`, no external URL (only the SVG namespace), and `url()` only for the fonts. The HTML carries small inline scripts for its own demos: part 2's F05 and F38 keep M07 / Recherche's ticked products in the browser's `localStorage`, and part 1's F44, F62 and F63 and part 3's F01, F03 and F04 have `onclick` or `onchange` handlers (B23's check and button, copying a reference). Nothing in the repository runs them (eslint, prettier and the copy lint skip `design/`), and the build doesn't copy them: Mes produits' selection is the server's registrations. Every catalog photo is the labelled missing-photo state ("Visuel non disponible") with its kind, "exacte" or "représentative" (T71; FQ19, FQ56); documents and an offer's photos are labelled file components.
6. **Copy.**
    - Punctuation script over all visible text and labels: no ordinary space before !, ?, :, ;, » or F; U+202F only between digit groups; "14 h" forms with U+00A0; no whole hour written "08:00" or "18:00".
    - Tu in buyer frames; vous in Espace Pro's and Studio's. The only "vous" or "votre" in part 1 is a shop's own words: its message in B09's conversation ("votre reçu") and its response to a review in B31 ("Merci pour votre retour").
    - Plan d'achat, Plan d'offre and Prix du Jour capitalised (ADR-030); no role word that assumes a gender (T47).
    - No mockup caption ("fictif", "démonstration", "maquette") in any frame; the "Retour Android · …" lines at the foot are the Back annotation, not copy.
    - The brief's exact words where it gave them: "Ton budget reste privé." (B06, B07, B08, B09); "Budget total pour cette quantité" (B06 / Étape 1, KD16); "Cette offre n’est plus disponible pour ta recherche modifiée." (part 1's F32, B09 / Offre retirée); "Remise non confirmée. Vérifiez la vente avant de recommencer." (part 2's F36). Where the brief asked for one neutral line, part 2's F21 (M05 / Demande close) reads "Cette demande n’est plus disponible pour votre boutique."; part 2's F33 and F34 (M17's invalid code and wrong branch) are the same screen, as the brief asked (A10).
7. **Privacy.**
    - No budget, and no "150 000", in parts 2 and 3; the buyer is never named to a shop (FQ48): no "Ben" in part 2.
    - Studio masks: S04 shows "+226 •• •• •• 27" and CL-••27; S05 shows no phone and no budget (T8, T13).
    - Part 1's F17 (B07 / Coordonnées détectées) shows the fictional "+226 00 00 00 27" the brief asked for, flagged before it could be sent.
    - B23's code: see question 1 below (T19; FQ50).
8. **Fixtures.** Ben, Maison Awa · Gounghin and the 2 December 2026 reference date, as handoffs 0 to 2; the shops that registered a product are synthetic (Wend Électronique · Pissy, Maison Awa · Gounghin, Boutique A · Gounghin, Boutique Issa · Ouaga 2000). Studio's operator is "Ben · Administration" at the rail's foot, as in handoff 2's desk frames; Studio shows the signed-in operator's own name and role. Studio's rail is ux §01's seven destinations. The masked account reference "CL-••27" shares its last digits with the masked phone "+226 •• •• •• 27" only because both are fixtures: a reference is never derived from a phone (web lane, T13).
9. **The questions.** `LIRE-MOI.md` answers each:
    - Part 1, Q1 (B23's code, D1 of the brief): the code stays hidden until the buyer ticks that they checked the product and the amount ("125 000 F CFA"), then "Afficher mon code". It's kept in memory only while B23 is open, offline too; reopened offline, B23 / Hors connexion (F48) shows no code. This is FQ50's default.
    - Part 1, Q2 (B08's news, D2 of the brief): "2 offres", "1 nouvelle offre" (a tag) and "1 nouveau message" (a bubble) are told apart, each with its own link.
    - Part 2, Q1 (M17's code): one native field of six digits, the digits visible, a paste normalised ("00 00 27" becomes 000027); a wrong code and a wrong branch read the same.
    - Part 2, Q2 (M16 / Contestés, F32): one reservation, "Réservation R-3218", with two cards, "Vente · Remise confirmée" and "Remboursement · À examiner", so the sale and the dispute stay separate records.
10. **Contact sheets** of all 142 frames (eleven sheets, made with ImageMagick outside the repository) were looked at, and eight frames at full size (part 2's F01 and F15; part 3's F07, F09, F16 and F29): on-brand, the branch, the labelled amount and the next action on every commercial screen, and the components of handoffs 0 to 2.

## Differences for the build (none blocks the delivery)

The rule wins until the founder decides; each is also written into the rows it touches in `design/reference/INVENTORY.md`.

- **D1. Six Studio frames draw two or three states side by side (web lane).** S02 / Catalogue (part 3's F16), S02 / Variantes manquantes (F29), S04 / Avis signalés (F07) and S05 / Demandes (F09) draw the queue with its first-use empty state ("Aucun dossier à traiter", "Catalogue vide") and its filtered empty state ("Aucun résultat pour ces filtres") side by side below it; S14 / Déjà en place (F37) draws its two cases, "L’état demandé est déjà en place" and "Aucun interrupteur applicable", side by side; S04 / Récupération ou suppression (F05) a lost number and a deletion request side by side. The build shows one at a time, from the frame's panels: the two empty states apart (ux §19; spec §22), and each case on its own, as Stage 1's two S14 snapshots do.
- **D2. The Caisse role's frames have three tabs (app lane).** Part 2's five frames drawn for the Caisse role (F01 M04 / Caissier, F28 M12 / Liste, F30 to F32 M16's three tabs) show Accueil, Ventes and Boutique, where ux §01 lists Espace Pro's five; the frames for other roles show five. ux §01 hides nothing by role in Espace Pro (only Studio "hides actions outside the operator's role"), so the rule wins: the build keeps the five tabs, and Demandes and Offres answer M03 / Accès refusé to a role that can't use them (spec §18; T20), as Stage 1 built. Whether a role's tab bar leaves out what it can't open is the founder's to decide: the slice that builds M04 / Caissier (slice 8) adds it to `docs/QUESTIONS.md` with that default, as handoff 2's D7 did for the roles' words.
- **D3. Three frames draw one variant of two (both lanes).** The brief asked for the second "beside, if it fits"; each part's `notes.html` gives the other's words.
    - B31 / Inactive ou restreinte (part 1's F59) draws the inactive branch, and W03 / Restreinte ou fermée (part 3's F13) the closed one. The restricted one, "Boutique vérifiée" with "Certaines activités de la boutique sont restreintes par l’équipe Mon Bro.", is built from the frame's components and those words.
    - M07 / Ma proposition (part 2's F15) draws the approval ("Votre proposition est approuvée.", the product registered once at the branch). Its file keeps the row's slug, `M07-proposition-refusee`, from Stage 1. The merge, the request to choose again and the refusal with its corrected resubmission are built from the frame's components and the notes' table.
- **D4. S04 / Récupération ou suppression sets no retention date (web lane).** Part 3's F05 lists what a deletion removes and what is kept "jusqu’à la clôture des obligations et l’échéance de conservation applicable", and shows "Échéance de conservation non établie. La suppression définitive reste indisponible." with "Finaliser la suppression" unavailable, because the specification names no duration. That agrees with the web lane's plan, which records a deletion request and leaves processing one to Stage 8 (spec §32; `docs/plans/stage-2-web.md` slice 6).

- **D5. B23 / Prêt à retirer's PNGs show the code after the check (app lane).** Part 1's F44, F62 and F63 are exported after the buyer ticked the check and chose "Afficher mon code", so the PNGs show the code ("000027") and its expiry. Their HTML opens before the tick, the code hidden and "Afficher mon code" disabled (`LIRE-MOI.md`, D1). Both are B23 / Prêt à retirer: the slice that builds it (slice 8) snapshots both, the state before the tick from the HTML and the components.

Resolved by this delivery: KD16 and KD17 (B06 / Étape 1), which part 1's F06 draws as the rule says.

## Not checked here

- Rendering the HTML through Playwright: the PNGs already match the artboards at 2×.
- 48-point targets measured frame by frame (the CSS sets `min-height: 48px` on buttons, links, chips and tabs; `qa-summary.json` reports 48).
- Contrast measured pixel by pixel: the tokens' pairs were measured in the starter pack.
- A side-by-side of every frame with the spec's screen rows beyond the text, the classes and the contact sheets.

## What the design PR did (app lane, 11 December 2026)

- **Unpacked the three zips** as delivered into `design/reference/claude-design/handoff-3/part-<n>/`, after checking each SHA-256 above: 149, 99 and 105 files. The unpacked deliveries and the named frames went in one commit, not the two `docs/DESIGN-HANDOFF.md`'s step 2 describes, as for handoff 2; the review compared every file with a fresh unpacking.
- **Named the files** by `docs/DESIGN-HANDOFF.md`'s naming rule with the script below, which reads each part's `manifest.json`: a frame "<id> / <state>" became `screens/<slug>.png` by its inventory row's slug (so "M07 / Ma proposition" is `M07-proposition-refusee` and "S02 / Aperçu périmé" `S02-fusion-perimee`), a narrow or 200 % frame `screens/<slug>-320.png` or `-200.png` on its base state's row. 142 files, no state added.
- **Copied the delivered PNGs as they are,** each exactly twice its artboard (the script asserts it). Nothing in a frame was changed.
- **Replaced six frames** of states that handoff 3 redraws for the catalog; each older file stays as it arrived in its handoff's folder (ADR-021):

| File | Was (SHA-256, first 16) | Now |
|---|---|---|
| `screens/M07-recherche.png` | handoff 1's F33 (`05a13aabf7ca4550`) | part 2's F05 (`95779f2f5ff51325`) |
| `screens/M07-aucun-resultat.png` | handoff 2's F15 (`0f2c62eaef5d8aaf`) | part 2's F11 (`0b332dcf4345474f`) |
| `screens/M07-produit-propose.png` | handoff 1's F34 (`896bf147ea5c9ff6`) | part 2's F12 (`9d18161fac82a4ea`) |
| `screens/M07-en-revue.png` | handoff 1's F35 (`eb574617e8681256`) | part 2's F13 (`48475a4858975d84`) |
| `screens/S02-variantes-manquantes.png` | handoff 1's F50 (`eea1bc10490bfff1`) | part 3's F29 (`d2fb7c0b38d83e7b`) |
| `screens/S02-proposition.png` | handoff 2's F33 (`846e57d362733b75`) | part 3's F30 (`02acb83945c0d4dc`) |

`screens/M07-aucun-resultat-320.png` (handoff 2's F50) stays: it draws Stage 1's design, and slice 3 shoots its 320 state from the new base frame.

- **Marked the states** in `design/reference/INVENTORY.md`: 136 rows `received 3` (95 app, 41 web, the web lane's included, as `docs/MILESTONES.md`'s "Lanes" lets the design PR), each with its frame's file, key and part, and its 320 or 200 % frame beside it; a note "F<k> of handoff 3's part <n> received" ends each row's notes, with "for the web lane to build from" (or "to rebuild from", for a state Stage 1 built) on the web lane's. Of the 136: 108 were `requested 3` (95 app, 13 web), 15 `new` (the web lane's S02 and S04 states added after the brief's first version), 11 `built from components` and 2 `built` (the web lane's Stage 1 states redrawn or drawn for the first time). M17 / Retrait / Acquittement keeps `received 0` (handoff 0's F21) with its 200 % frame, part 2's F37, named beside it. KD16 and KD17 say part 1's F06 draws them. The differences D1 to D5 are written into the 16 rows they touch. The 13 web rows' "In handoff 3's brief (part 2)" read "(part 3, since its revision 1)", where the revised brief put them. No question is added to `docs/QUESTIONS.md` here: D2's goes in with the slice that builds M04 / Caissier, and the other differences follow a rule or a plan already written.
- **Counts** (`python3 tools/ci/inventory_counts.py`): 72 families and 411 states (302 app, 109 web); 136 `received 3`.

## The files

Each delivered PNG, as it is in `design/reference/screens/` (width × height in pixels, at 2×), by part:

Part 1:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B04 / Retrait du jour | `screens/B04-retrait-du-jour.png` (780×2206) | `ebb8c342fd1257c0` |
| F02 | B05 / Résultats | `screens/B05-resultats.png` (780×3556) | `f1fcbe073706845a` |
| F03 | B05 / Modèle à préciser | `screens/B05-modele-a-preciser.png` (780×2176) | `9bc95ae083a4336c` |
| F04 | B05 / Aucun résultat | `screens/B05-aucun-resultat.png` (780×1688) | `a56373e5cad39310` |
| F05 | B05 / Brouillon hors ligne | `screens/B05-brouillon-hors-ligne.png` (780×1688) | `c32280d12dc2024a` |
| F06 | B06 / Étape 1 | `screens/B06-etape-1.png` (780×3642) | `1e67e0c508daa6e0` |
| F07 | B06 / Brouillon enregistré | `screens/B06-brouillon-enregistre.png` (780×1688) | `c0b34f5352981374` |
| F08 | B06 / Quantité modifiée | `screens/B06-quantite-modifiee.png` (780×3682) | `4f21d965a196986d` |
| F09 | B06 / Montant invalide | `screens/B06-montant-invalide.png` (780×3698) | `7f9911066632f13c` |
| F10 | B06 / Photo à renvoyer | `screens/B06-photo-a-renvoyer.png` (780×4584) | `47680ccc4c039f54` |
| F11 | B06 / Produit à suggérer | `screens/B06-produit-a-suggerer.png` (780×2440) | `d0da2564bf814986` |
| F12 | B06 / Suggestion envoyée | `screens/B06-suggestion-envoyee.png` (780×1688) | `162510b8320bc50a` |
| F13 | B07 / Zones par défaut | `screens/B07-zones-par-defaut.png` (780×1702) | `acae4f096b6afa47` |
| F14 | B07 / Zones ajoutées | `screens/B07-zones-ajoutees.png` (780×2018) | `949a33c01c5de58a` |
| F15 | B07 / Aperçu boutique | `screens/B07-apercu-boutique.png` (780×3554) | `d21a169ce162e766` |
| F16 | B07 / Aucune boutique | `screens/B07-aucune-boutique.png` (780×1798) | `f76d44c1954aa144` |
| F17 | B07 / Coordonnées détectées | `screens/B07-coordonnees-detectees.png` (780×1938) | `5c4d91216853ac3e` |
| F18 | B07 / Envoi en double | `screens/B07-envoi-en-double.png` (780×1688) | `7745bc7b9b586e31` |
| F19 | B07 / Recherche publiée | `screens/B07-recherche-publiee.png` (780×1688) | `7fb279e8992184c5` |
| F20 | B08 / Aucune réponse | `screens/B08-aucune-reponse.png` (780×1990) | `38effe8c5e943711` |
| F21 | B08 / Nouvelle offre | `screens/B08-nouvelle-offre.png` (780×1688) | `6df47130211a76a0` |
| F22 | B08 / En pause ou réservée | `screens/B08-en-pause-ou-reservee.png` (780×1868) | `1e51a185672d4fad` |
| F23 | B08 / Fermée | `screens/B08-fermee.png` (780×1688) | `d905e03115830acd` |
| F24 | B08 / Expirée | `screens/B08-expiree.png` (780×1688) | `425ea3b553448c75` |
| F25 | B08 / Rouverte | `screens/B08-rouverte.png` (780×1742) | `a71fdd793648c6f8` |
| F26 | B08 / Suggestion en revue | `screens/B08-suggestion-en-revue.png` (780×1814) | `81046ec372e8b170` |
| F27 | B08 / Informations demandées | `screens/B08-informations-demandees.png` (780×1778) | `2a83da56d1af8ed8` |
| F28 | B08 / Produit ajouté | `screens/B08-produit-ajoute.png` (780×2312) | `d455ad107a278b5f` |
| F29 | B09 / Offre | `screens/B09-offre.png` (780×3240) | `e5c3a7df3a8a33c2` |
| F30 | B09 / Alternative | `screens/B09-alternative.png` (780×3520) | `f1e2b507627c2a7c` |
| F31 | B09 / À reconfirmer | `screens/B09-a-reconfirmer.png` (780×3664) | `2b6c460e407bdd92` |
| F32 | B09 / Offre retirée | `screens/B09-offre-retiree.png` (780×1970) | `50d75fcb78568106` |
| F33 | B09 / Offre modifiée | `screens/B09-offre-modifiee.png` (780×1688) | `0f86dfdce6e70dbb` |
| F34 | B09 / Offre expirée | `screens/B09-offre-expiree.png` (780×3484) | `c13c76e34145fc12` |
| F35 | B09 / Conversation | `screens/B09-conversation.png` (780×1930) | `f7ef98ce4fe9f31b` |
| F36 | B09 / Conversation sans réponse | `screens/B09-conversation-sans-reponse.png` (780×1922) | `6b1f58bf89388dc8` |
| F37 | B22 / À retirer | `screens/B22-a-retirer.png` (780×2136) | `1ea386a5bf0803e0` |
| F38 | B22 / Mes réservations | `screens/B22-mes-reservations.png` (780×1688) | `a4a57c9f7753a218` |
| F39 | B22 / Réservation expirée | `screens/B22-reservation-expiree.png` (780×1688) | `5c7c022e0e26e8f7` |
| F40 | B22 / Prix modifié | `screens/B22-prix-modifie.png` (780×2060) | `ae4d29f28c20d19a` |
| F41 | B22 / Annulée | `screens/B22-annulee.png` (780×1688) | `c6c39db6bbb285e5` |
| F42 | B22 / Rupture de stock | `screens/B22-rupture-de-stock.png` (780×1688) | `6250a7dede4e209b` |
| F43 | B22 / Boutique suspendue | `screens/B22-boutique-suspendue.png` (780×2218) | `08cfa7dbe6dc1c81` |
| F44 | B23 / Prêt à retirer | `screens/B23-pret-a-retirer.png` (780×2566) | `ac34866ae7a2c595` |
| F45 | B23 / Expiré | `screens/B23-expire.png` (780×1688) | `524516a6d3483284` |
| F46 | B23 / Déjà remis | `screens/B23-deja-remis.png` (780×1688) | `5e5527b2193d236e` |
| F47 | B23 / Contesté | `screens/B23-conteste.png` (780×1688) | `6e8c65c0abadebba` |
| F48 | B23 / Hors connexion | `screens/B23-hors-connexion.png` (780×2430) | `be73b518a9b245fb` |
| F49 | B24 / Payé en boutique | `screens/B24-paye-en-boutique.png` (780×3534) | `7dcba6c2e75d09ba` |
| F50 | B24 / Avis déjà donné | `screens/B24-avis-deja-donne.png` (780×2716) | `f03eb68296727ace` |
| F51 | B30 / Joindre une preuve | `screens/B30-joindre-une-preuve.png` (780×1918) | `cfbb8181ada18754` |
| F52 | B30 / Envoi à reprendre | `screens/B30-envoi-a-reprendre.png` (780×2094) | `e612752b90eed990` |
| F53 | B30 / Pris en charge | `screens/B30-pris-en-charge.png` (780×1720) | `8bacd1d36e818013` |
| F54 | B30 / Résolu | `screens/B30-resolu.png` (780×2020) | `e6f6a3d10a329c31` |
| F55 | B30 / Recours | `screens/B30-recours.png` (780×1928) | `df54d7aac0ba44ad` |
| F56 | B31 / Fiche | `screens/B31-fiche.png` (780×3506) | `9d77a082cbb2f570` |
| F57 | B31 / Autre succursale | `screens/B31-autre-succursale.png` (780×2112) | `13ef7eab04716f46` |
| F58 | B31 / Fermée aujourd'hui | `screens/B31-fermee-aujourd-hui.png` (780×3022) | `8abf84e05a686974` |
| F59 | B31 / Inactive ou restreinte | `screens/B31-inactive-ou-restreinte.png` (780×2874) | `c563f4e41ce4e144` |
| F60 | B06 / Étape 1 / 200 % | `screens/B06-etape-1-200.png` (780×7526) | `3512f50bbefcd7db` |
| F61 | B09 / Offre / 200 % | `screens/B09-offre-200.png` (780×6520) | `e9aaa9349da96ba5` |
| F62 | B23 / Prêt à retirer / 320 | `screens/B23-pret-a-retirer-320.png` (640×2614) | `b1ced7fc5f1aa8dc` |
| F63 | B23 / Prêt à retirer / 200 % | `screens/B23-pret-a-retirer-200.png` (780×5394) | `c5bf8a67bf4c0d95` |

Part 2:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | M04 / Caissier | `screens/M04-caissier.png` (780×1688) | `483052b1ad62eb96` |
| F02 | M07 / Mes produits | `screens/M07-mes-produits.png` (780×5942) | `32e0642bbe02bbb2` |
| F03 | M07 / Aucun produit | `screens/M07-aucun-produit.png` (780×1688) | `78897686d75b9782` |
| F04 | M07 / Type de boutique | `screens/M07-type-de-boutique.png` (780×1688) | `e802932508f0f49d` |
| F05 | M07 / Recherche | `screens/M07-recherche.png` (780×2530) | `95779f2f5ff51325` |
| F06 | M07 / Variante et état | `screens/M07-variante-et-etat.png` (780×1906) | `c2cfd8b2f5841b48` |
| F07 | M07 / Vérifier la sélection | `screens/M07-verifier-la-selection.png` (780×2066) | `6f746a42e9f2d19b` |
| F08 | M07 / Enregistrement à reprendre | `screens/M07-enregistrement-a-reprendre.png` (780×2104) | `4e1587003180f459` |
| F09 | M07 / Produits enregistrés | `screens/M07-produits-enregistres.png` (780×2146) | `9900771cb337cd85` |
| F10 | M07 / Mettre en pause | `screens/M07-mettre-en-pause.png` (780×2090) | `1385db824d3f7cfe` |
| F11 | M07 / Aucun résultat | `screens/M07-aucun-resultat.png` (780×1688) | `0b332dcf4345474f` |
| F12 | M07 / Produit proposé | `screens/M07-produit-propose.png` (780×3944) | `9d18161fac82a4ea` |
| F13 | M07 / En revue | `screens/M07-en-revue.png` (780×1688) | `48475a4858975d84` |
| F14 | M07 / Informations demandées | `screens/M07-informations-demandees.png` (780×2084) | `55c84574c84544d2` |
| F15 | M07 / Ma proposition | `screens/M07-proposition-refusee.png` (780×1812) | `88f48e897341dfcf` |
| F16 | M05 / Liste | `screens/M05-liste.png` (780×1940) | `13b4485fabb73a8d` |
| F17 | M05 / Détail | `screens/M05-detail.png` (780×3432) | `6c0e71ba34d4df12` |
| F18 | M05 / À reconfirmer | `screens/M05-a-reconfirmer.png` (780×2622) | `1dda2885e7c71862` |
| F19 | M05 / Expirée | `screens/M05-expiree.png` (780×2140) | `37c4570878c4698a` |
| F20 | M05 / Déjà répondu | `screens/M05-deja-repondu.png` (780×2320) | `b2dc7d29a6352f80` |
| F21 | M05 / Demande close | `screens/M05-demande-close.png` (780×2018) | `c48f1ef09f8ca77f` |
| F22 | M06 / Rédaction | `screens/M06-redaction.png` (780×4206) | `2216f7e8cd675913` |
| F23 | M06 / Aperçu acheteur | `screens/M06-apercu-acheteur.png` (780×2714) | `3dc8bea94d520c87` |
| F24 | M06 / Révision acceptée | `screens/M06-revision-acceptee.png` (780×2196) | `3d34b56fce89ccbd` |
| F25 | M06 / Refusée | `screens/M06-refusee.png` (780×1916) | `8d05e5349203d1b7` |
| F26 | M06 / À reconfirmer | `screens/M06-a-reconfirmer.png` (780×2124) | `490e5dae31b84682` |
| F27 | M06 / Conversation | `screens/M06-conversation.png` (780×1804) | `42bd1de1e240782c` |
| F28 | M12 / Liste | `screens/M12-liste.png` (780×2190) | `4fbae9162078ae51` |
| F29 | M12 / Libérée | `screens/M12-liberee.png` (780×1688) | `91956f91d3941f1a` |
| F30 | M16 / À remettre | `screens/M16-a-remettre.png` (780×1688) | `a292b61bcc8953e3` |
| F31 | M16 / Remis | `screens/M16-remis.png` (780×1688) | `71aba00aa9caea79` |
| F32 | M16 / Contestés | `screens/M16-contestes.png` (780×1860) | `13c2ec6308e470d8` |
| F33 | M17 / Retrait / Code invalide | `screens/M17-retrait-code-invalide.png` (780×1688) | `c7e11a06c13f0153` |
| F34 | M17 / Retrait / Mauvaise boutique | `screens/M17-retrait-mauvaise-boutique.png` (780×1688) | `eb8863d469344447` |
| F35 | M17 / Retrait / Déjà remis | `screens/M17-retrait-deja-remis.png` (780×1688) | `86a257862efab140` |
| F36 | M17 / Retrait / Remise non confirmée | `screens/M17-retrait-remise-non-confirmee.png` (780×1688) | `1cce2be7dc376c1c` |
| F37 | M17 / Retrait / Acquittement / 200 % | `screens/M17-retrait-acquittement-200.png` (780×3232) | `3e37b5c8c5179a6a` |
| F38 | M07 / Recherche / 200 % | `screens/M07-recherche-200.png` (780×5478) | `df3cde5f3d8c586b` |

Part 3:

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | S04 / Recherche masquée | `screens/S04-recherche-masquee.png` (2560×1600) | `cf13ad2b49fd824e` |
| F02 | S04 / Aucun compte trouvé | `screens/S04-aucun-compte-trouve.png` (2560×1600) | `2c31cf88080d636a` |
| F03 | S04 / Motif d'accès | `screens/S04-motif-d-acces.png` (2560×1600) | `fb57f0c5dacdf606` |
| F04 | S04 / Compte | `screens/S04-compte.png` (2560×1600) | `d4e9bfab2e2076d5` |
| F05 | S04 / Récupération ou suppression | `screens/S04-recuperation-ou-suppression.png` (2560×1600) | `975930ba2dd77445` |
| F06 | S04 / Demande traitée | `screens/S04-demande-traitee.png` (2560×1600) | `e90b78c30904084c` |
| F07 | S04 / Avis signalés | `screens/S04-avis-signales.png` (2560×1600) | `cda9fbe46864447e` |
| F08 | S04 / Avis signalé | `screens/S04-avis-signale.png` (2560×1600) | `598946c6f47d0e72` |
| F09 | S05 / Demandes | `screens/S05-demandes.png` (2560×1600) | `e01b360d28ebd8c6` |
| F10 | S05 / Demande | `screens/S05-demande.png` (2560×1600) | `41d78a55cf4c7926` |
| F11 | S05 / Décision enregistrée | `screens/S05-decision-enregistree.png` (2560×1600) | `cf381a1c43e8b3a0` |
| F12 | W03 / Fiche | `screens/W03-fiche.png` (780×4312) | `b8e88347fc833d23` |
| F13 | W03 / Restreinte ou fermée | `screens/W03-restreinte-ou-fermee.png` (780×1688) | `2f8a015e201f28d7` |
| F14 | W03 / Introuvable | `screens/W03-introuvable.png` (780×1688) | `f5333eb9e25aa406` |
| F15 | W03 / Sections vides | `screens/W03-sections-vides.png` (780×2610) | `56467995182198a9` |
| F16 | S02 / Catalogue | `screens/S02-catalogue.png` (2560×1600) | `5a0beab71b189964` |
| F17 | S02 / Famille | `screens/S02-famille.png` (2560×1600) | `e7af32470cdff2f2` |
| F18 | S02 / Variante | `screens/S02-variante.png` (2560×1600) | `da5c23e7d4699de5` |
| F19 | S02 / Vérifications | `screens/S02-verifications.png` (2560×1600) | `04ac9e5f1d06cf25` |
| F20 | S02 / Aperçu mobile | `screens/S02-apercu-mobile.png` (2560×1600) | `02997ceb6e6c64e6` |
| F21 | S02 / Publication enregistrée | `screens/S02-publication-enregistree.png` (2560×1600) | `e5d6392a2f66d77c` |
| F22 | S02 / Archivage | `screens/S02-archivage.png` (2560×1600) | `c0c061adf359fd40` |
| F23 | S02 / Schémas de catégorie | `screens/S02-schemas-de-categorie.png` (2560×1600) | `dbb9e7b990a3c290` |
| F24 | S02 / Types de boutique | `screens/S02-types-de-boutique.png` (2560×1600) | `2b9f7f6d6c97487c` |
| F25 | S02 / Photothèque | `screens/S02-phototheque.png` (2560×1600) | `092d75b578602a27` |
| F26 | S02 / Approbation d'une photo | `screens/S02-approbation-d-une-photo.png` (2560×1600) | `57cc5d01b91cf3c8` |
| F27 | S02 / Photo retirée | `screens/S02-photo-retiree.png` (2560×1600) | `158a806c56cd735a` |
| F28 | S02 / Informations demandées | `screens/S02-informations-demandees.png` (2560×1600) | `95ea2abb2af19f9b` |
| F29 | S02 / Variantes manquantes | `screens/S02-variantes-manquantes.png` (2560×1600) | `d2fb7c0b38d83e7b` |
| F30 | S02 / Proposition | `screens/S02-proposition.png` (2560×1600) | `02acb83945c0d4dc` |
| F31 | S02 / Décision enregistrée | `screens/S02-decision-enregistree.png` (2560×1600) | `8c45c41e6f5c6114` |
| F32 | S02 / Rattachement | `screens/S02-rattachement.png` (2560×1600) | `ee71d79983f43c48` |
| F33 | S02 / Déjà décidée | `screens/S02-deja-decidee.png` (2560×1600) | `92a0e315b9dc4fdd` |
| F34 | S02 / Aperçu périmé | `screens/S02-fusion-perimee.png` (2560×1600) | `85a671c23323b4ab` |
| F35 | S03 / File | `screens/S03-file.png` (2560×1600) | `1b92c76568de1bf5` |
| F36 | S14 / Aperçu périmé | `screens/S14-apercu-perime.png` (2560×1600) | `08fbfed348bb76c9` |
| F37 | S14 / Déjà en place | `screens/S14-deja-en-place.png` (2560×1600) | `564fa80600c93bfd` |
| F38 | S14 / Activation bloquée | `screens/S14-activation-bloquee.png` (2560×1600) | `2e925a7becef7d5b` |
| F39 | S14 / Interrupteur modifié | `screens/S14-interrupteur-modifie.png` (2560×1600) | `2da61eb7943ffb77` |
| F40 | S14 / Nouvel interrupteur · commerce | `screens/S14-nouvel-interrupteur-commerce.png` (2560×1600) | `61f82d4cb9b1aab9` |
| F41 | S14 / Aucun interrupteur | `screens/S14-aucun-interrupteur.png` (2560×1600) | `5e1c5ed87c3df0ab` |

## The naming script

Run from the repository root with the delivery unpacked into `design/reference/claude-design/handoff-3/part-<n>/` (`python3 -I place.py /tmp/placed-3.json`); it wrote the 142 files in `screens/` and printed `142`.

```python
# Names handoff 3's PNGs by docs/DESIGN-HANDOFF.md's naming rule (app/st2-handoff-3), as handoff 2's
# script did (docs/design/handoff-2/check.md, "The naming script"): each frame's title to its
# inventory state's id (the row's second column, so "M07 / Ma proposition" is M07-proposition-refusee
# and "S02 / Aperçu périmé" S02-fusion-perimee), a narrow or 200 % frame to "-320" or "-200" after its
# base state's id; every PNG checked at twice its artboard, copied as delivered into
# design/reference/screens/. Run from the repository root: python3 -I place.py /tmp/placed-3.json
import hashlib
import json
import re
import shutil
import struct
import sys

BASE = "design/reference/claude-design/handoff-3/part-{}/"
ROW = re.compile(r"^\| ([A-Z]\d+ / [^|]+?) \| `([^`]+)` \|")
VARIANT = re.compile(r"^(.*) / (200 %|320)$")


def dims(path):
    with open(path, "rb") as f:
        head = f.read(24)
    return struct.unpack(">II", head[16:24])


ids = {}
for line in open("design/reference/INVENTORY.md", encoding="utf-8"):
    match = ROW.match(line)
    if match:
        ids[match.group(1)] = match.group(2)
placed = []
for part in (1, 2, 3):
    base = BASE.format(part)
    for board in json.load(open(base + "manifest.json", encoding="utf-8"))["artboards"]:
        assert board["group"] == "frames", board
        title, suffix = board["title"], ""
        variant = VARIANT.match(title)
        if variant:
            title, suffix = variant.group(1), "-200" if variant.group(2) == "200 %" else "-320"
        src = base + board["png"]
        width, height = dims(src)
        assert (width, height) == (board["width"] * 2, board["height"] * 2), (src, width, height)
        dst = "design/reference/screens/" + ids[title] + suffix + ".png"
        shutil.copyfile(src, dst)
        digest = hashlib.sha256(open(dst, "rb").read()).hexdigest()
        placed.append((part, board["key"], board["title"], dst, width, height, digest))
json.dump(placed, open(sys.argv[1] if len(sys.argv) > 1 else "/tmp/placed-3.json", "w"), ensure_ascii=False, indent=0)
print(len(placed))
```
