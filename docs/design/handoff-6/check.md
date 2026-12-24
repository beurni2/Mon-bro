# Handoff 6: the check of Claude Design's delivery

Checked by the app lane on 24 December 2026, against `docs/design/handoff-6/brief.md` as it is on `main` since PR #325 and `docs/DESIGN-HANDOFF.md`, in this design PR, `app/st3-handoff-6` (`docs/plans/stage-3-app.md`, slice 11), which brings the export into the repository. It builds no screen: each slice of the plan builds its own from these frames. The W03 frame is the web lane's to build from.

## The file

The founder attached the export in the app thread at 02:52 UTC on 2026-12-24. It's kept as it arrived, outside the repository, in the project's `design/handoff-6/exports/` folder, and unpacked as it arrived into `design/reference/claude-design/handoff-6/`.

| File | SHA-256 | Size | Entries | Unpacked |
|---|---|---|---|---|
| `Mon_Bro_Design_Handoff_6_Prix_du_Jour.zip` | `a01622d821414bebc7eb36067147fe5f051e731d096c3364557f285531605fdc` | 4.2 MB | 53 | 5.6 MB |

- No links, absolute paths, climbing paths or `.git`, so nothing was skipped.
- What it holds:
    - `manifest.json`: the 20 frames, each with its title, slug, day and hour, size, PNG and SVG;
    - `README.md` and `NOTES_ET_DECISIONS.md`: the answers to the brief's five questions, the differences and what's left to decide;
    - `Mon_Bro_Handoff_6_Prix_du_Jour.pdf`: one page per frame, 20, each frame as a picture under its title and hour;
    - `png/frames/`: one PNG per frame at 2×; `svg/frames/`: the same with editable text, the only editable form;
    - `proposed-icons/`: two drawings of one icon, a heart (below, "The heart");
    - `fonts/`: Source Sans 3 Regular, Semibold and Bold with `OFL.txt`, byte for byte handoff 4's;
    - `references/`: the forest wordmark, byte for byte the brand's;
    - `make_frames.py`: the Python that drew the frames. Nothing in the repository runs it.
- No token was added.

## What was checked

1. **Every frame the brief names is there:** 20, titled and slugged exactly as the brief and in its order (a script compares `manifest.json` with the brief's list: 0 mismatches). Every inventory row `requested 6` has its frame, and two frames redraw states of handoff 0 (B11 / Plusieurs prix, M08 / Confirmer mes prix).
2. **Sizes.** Every PNG is exactly twice its artboard and every SVG its size: 390 points wide, 844 high, but M08 / Modifier un prix (878) and W03 / Prix du Jour (1 474).
3. **Words.** Every quoted word of the brief is on its frame, no-break spaces apart (a script over the SVGs' text), but one that no frame was asked to draw: « Confirmer les 2 prix », what M08's button becomes once two lines are ticked. Tu for the buyer, vous for the shop. No ordinary space before a colon, a semicolon, « ! », « ? », « » » or « F », U+202F only between digits, no whole hour written "08:00".
4. **Brand.** Source Sans 3 alone in the SVGs, with tabular figures; the PDF's titles embed its Regular and Bold. Every colour is a token of `design/reference/brand/tokens/mon_bro.json` but the thin lines' (D16). No sunshine.
5. **No photographs, nothing fetched.** No image, script, link or external address in the SVGs. Wherever a product has a photo place, it shows the labelled missing-photo state (T71).
6. **Privacy.** No name, number or budget of a buyer on a shop's page: « Client 1 sur 2 » and the hour asked (T8, T10; FQ48). The private answer is on a page of its own and on none of the public ones (T11): 13 800 F CFA is on B12 / Réponse privée, M09 / Au client, M09 / Réponse envoyée and the buyer's own B27, and nowhere else.
7. **The rules of the day's price** (T2, T4). Where a shop's price is shown to choose or to act on (B11, B12, M08, W03, B25's price reached), its shop, its zone and its hour are there. The lists' « dès 14 000 F » (B04, B10, B26) is the lowest of several shops', as the brief defined it: it opens the comparison, which has them. Two amounts say less than they should: D10 and D11. « Prix le plus bas confirmé » never speaks of the city, and the comparison is in the order of price.
8. **One feature** (T66). No request, offer or plan beside a price, but what the brief asked to keep: the tab bar, Accueil's green card and « Bientôt · Les bons plans », Recherches' own list.
9. **Simple** (the founder's word of 23 December 2026, ADR-067): one filled button a page at most, lists without boxes, each fact once. Beyond the brief's words the frames add only what a page needs to stand: its header (« Le Prix du Jour », « Prix demandé », « Créer une alerte »), a field's label (« Votre prix », « Prix en boutique »), one line on B27, and on W03 the page's own content from handoff 4.
10. **The five questions,** as `NOTES_ET_DECISIONS.md` answers them:
    - **Favoris:** a heart, outlined when not kept and filled when kept; it reads « Ajouter aux favoris », then « Retirer des favoris ».
    - **Réserver and Voir la boutique:** the same outlined button on every shop's line, none filled, so the order and the look recommend nobody.
    - **The private answer:** its own page and title, « Ce prix est pour toi », the filled button under it; a second shop's answer comes below, drawn the same way.
    - **Twenty prices to confirm:** « Tout sélectionner » ticks every line that has a price; the shop reads each amount in the list and unticks or changes any; the button counts them.
    - **Twenty prices on a shop's public page:** the three latest, then « Voir tous les prix »; with three or fewer, no button.

## Differences for the build (none blocks the delivery)

The rule wins until the founder decides; each is for the slice that builds the state.

**Espace Pro**
- **D1. Five frames without the tab bar or a way back** (M08's two, M09 / Au client, Réponse envoyée, Publier aussi en boutique). The build keeps Espace Pro's five tabs, as Mes produits and the stock do, and the way back its inner pages have, so a shop leaves « Publier un prix pour tous » without publishing. M08's « Confirmer les 2 prix » goes in the bar above the tabs, where « Ajouter des produits » is in Mes produits: with twenty lines, a button at the end of the list is far from the first ticks.
- **D2. M08 with a line open** has « Enregistrer » and no « Confirmer mes prix ». The build does the same, one filled button at a time, with « Annuler » beside it; what was ticked stays ticked.
- **D3. M09 / Prix demandés: the buyers' requests lost their cards.** The television's request has no card, chevron or « Expire le… », and no heading, so it reads as a second price asked for. The build keeps today's request cards, and the section « Prix demandés » above them (FQ114).
- **D4. The amount on « Publier un prix pour tous »** is 14 500 F CFA, Maison Awa's price of the day before. The build starts from the shop's last public price, or an empty field. It never carries the private 13 800 over (T11).

**The buyer**
- **D5. Recherches (B08).** The frame's card has no « En cours » mark and the page no « Créer une recherche ». The build keeps today's page and adds the two lines under it.
- **D6. The heart in the list of favourites (B26).** Only the shop's line has it. The build puts the same heart on the three, or a pack could be removed only from its own page.
- **D7. B12 / Envoyée lost « Élargir mes zones ».** The brief replaced the button alone. The build keeps it: more zones may be added to a request already sent.
- **D8. Lines that open a page.** B08's have a chevron; those of B04, B10, B25 and B26 don't. The build puts it on all of them, as today's lists do.
- **D9. B25 / Prix cible atteint.** « Gounghin et Pissy · jusqu'au 1er janvier 2027 » stands right under « Confirmé aujourd'hui à 9 h » and reads as the price's end. The build sets the alert's own facts apart from the price's (its target, its zones, its end), the same way on both alerts.
- **D10. B25 / Créer une alerte.** « Prix le plus bas confirmé · 14 000 F CFA » has no hour. The build says it, as Accueil does.
- **D11. B27.** « Prix dans une autre boutique ce jour-là » has lost the brief's "lowest" (FQ109), and the price of reference its zone and hour. The build writes « Prix le plus bas dans une autre boutique ce jour-là », with the shop, its zone and when it was confirmed (spec §20, "dated evidence"), and a date on every purchase, the fan's too.

**Everywhere**
- **D12. An amount in its field.** « 14 300 » alone on M08; « 13 500 F CFA » on B25, « 13 800 F CFA » and « 14 500 F CFA » on M09. The build uses the app's one amount field, the shop's offer's.
- **D13. Words that break badly.** « sac de 25 / kg », « bidon de / 5 L »: an ordinary space between a number and its unit. The build keeps the catalog's no-break space (T48).
- **D14. « Pas de photo » at 9 points,** below the app's smallest text (12). The build keeps the missing photo labelled (T71) at a size that reads.
- **D15. W03 (web lane).** The web lane builds from the frame. It answered on 24 December 2026: the three latest prices then « Voir tous les prix », in its Stage 3 plan; the « Plans d'offre » section, left out of this frame, stays on the page; the hour of a confirmation is said with its date (« confirmé le 2 décembre à 08:40 »), because a page left open overnight would make « aujourd'hui » false (T48). The shop's photos and the page's footer, also left out here, are built and stay.
- **D16. The thin lines' colour,** `#C9D8CE`, isn't a token. The build uses the app's own line colour.

## The heart

The export proposes one icon, in two states, on the icon set's grid (24 points, strokes of 1.8, rounded). It's the founder's to approve, as handoff 4's three were on 20 December 2026: approving this design PR approves it. It goes into `apps/mobile/src/ui/Icon.tsx` with the slice that builds Favoris.

## Not checked here

- 48-point targets and spoken labels: the slices check them on what they build.
- 320 points and 200 % text: the brief asked for 390 points alone; each slice shoots both.

## What the design PR did

- **Unpacked** the export as delivered (53 files, compared with a fresh unpacking).
- **Named the files:** `design/reference/screens/<slug>.png`, the delivered PNG as it is. Two replace handoff 0's, which stay in `claude-design/handoff-0/`: `B11-plusieurs-prix.png` and `M08-confirmer-mes-prix.png`.
- **Marked the states** in `design/reference/INVENTORY.md`: 17 rows `requested 6` and two `received 0` are `received 6`, each with its frame's file and key; W03 / Prix du Jour is a new row, for the web lane to build from. Each row names the differences above that touch it.

## The files

Each delivered PNG, as it is in `design/reference/screens/` (width × height in pixels, at 2×):

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B04 / Prix du Jour | `screens/B04-prix-du-jour.png` (780×1688) | `c7cdea0f533b8d17` |
| F02 | B10 / Produits | `screens/B10-produits.png` (780×1688) | `49adefa2ef8e3dba` |
| F03 | B11 / Plusieurs prix | `screens/B11-plusieurs-prix.png` (780×1688) | `9a72bb33066647b3` |
| F04 | B11 / Aucun prix | `screens/B11-aucun-prix.png` (780×1688) | `b5945e344e42229f` |
| F05 | B12 / Envoyée | `screens/B12-envoyee.png` (780×1688) | `65be685752b04f3f` |
| F06 | B12 / Réponse privée | `screens/B12-reponse-privee.png` (780×1688) | `892c1df4b7b764f8` |
| F07 | B08 / Recherches et prix | `screens/B08-recherches-et-prix.png` (780×1688) | `054439589e67dc7b` |
| F08 | B08 / Prix demandés | `screens/B08-prix-demandes.png` (780×1688) | `445bf5e0280e65eb` |
| F09 | B25 / Créer une alerte | `screens/B25-creer-une-alerte.png` (780×1688) | `03ccf1b67acee158` |
| F10 | B25 / Prix cible atteint | `screens/B25-prix-cible-atteint.png` (780×1688) | `85b95718f7b5c6af` |
| F11 | B26 / Enregistré | `screens/B26-enregistre.png` (780×1688) | `b5a4624a7d3429ea` |
| F12 | B27 / Achat terminé | `screens/B27-achat-termine.png` (780×1688) | `f3343905720866f9` |
| F13 | M04 / Prix à confirmer | `screens/M04-prix-a-confirmer.png` (780×1688) | `6f4f4c6402ab2957` |
| F14 | M08 / Confirmer mes prix | `screens/M08-confirmer-mes-prix.png` (780×1688) | `1e6cf715358bbb05` |
| F15 | M08 / Modifier un prix | `screens/M08-modifier-un-prix.png` (780×1756) | `0994f31690fcdeb6` |
| F16 | M09 / Prix demandés | `screens/M09-prix-demandes.png` (780×1688) | `0aa1f8521dd7247e` |
| F17 | M09 / Au client | `screens/M09-au-client.png` (780×1688) | `c1a6e9623cd20864` |
| F18 | M09 / Réponse envoyée | `screens/M09-reponse-envoyee.png` (780×1688) | `85f3e9cdf0b252fa` |
| F19 | M09 / Publier aussi en boutique | `screens/M09-publier-aussi-en-boutique.png` (780×1688) | `0345c8b0f8fd6e64` |
| F20 | W03 / Prix du Jour | `screens/W03-prix-du-jour.png` (780×2948) | `e58bfb106c568e5f` |
