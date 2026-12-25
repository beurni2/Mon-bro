# Handoff 7: the check of Claude Design's delivery

Checked by the app lane on 25 December 2026, against `docs/design/handoff-7/brief.md` and `docs/DESIGN-HANDOFF.md`. The export came before the plan was merged, so it's brought into the repository by the plan's own PR, `app/st4-plan` (`docs/plans/stage-4-app.md`, slice 1). It builds no screen: each slice of the plan builds its own from these frames.

## The file

The founder attached the export in the app thread at 04:21 UTC on 2026-12-25. It's kept as it arrived, outside the repository, in the project's `design/handoff-7/exports/` folder, and unpacked as it arrived into `design/reference/claude-design/handoff-7/`.

| File | SHA-256 | Size | Entries | Unpacked |
|---|---|---|---|---|
| `Mon_Bro_Design_Handoff_7_Paiements.zip` | `e3476b6a58fac5567b555b3d69c1120d6cd0b22b74e29b011a85bb7294eee13e` | 3.0 MB | 34 | 4.1 MB |

- No links, absolute paths, climbing paths or `.git`, so nothing was skipped.
- What it holds:
    - `manifest.json`: the 12 frames, each with its title, slug, day and hour, size, PNG and SVG;
    - `README.md` and `NOTES_ET_DECISIONS.md`: the answers to the brief's four questions, the differences and what the frames don't prove;
    - `Mon_Bro_Handoff_7_Paiements.pdf`: one page per frame, 12, under its title and hour;
    - `png/frames/`: one PNG per frame at 2×; `svg/frames/`: the same with editable text;
    - `fonts/`: Source Sans 3 Regular, Semibold and Bold with `OFL.txt`, byte for byte handoff 6's;
    - `references/`: the forest wordmark, byte for byte handoff 6's;
    - `make_frames.py`: the Python that drew the frames. Nothing in the repository runs it.
- No token and no icon was added.

## What was checked

1. **Every frame the brief names is there:** 12, titled and slugged exactly as the brief and in its order. Every inventory row `requested 7` has its frame.
2. **Sizes.** Every PNG is 780×1688, exactly twice its artboard of 390×844 points.
3. **Words and amounts.** Every quoted word and every amount of the brief is on its frame (a script over the SVGs' text). Tu for the buyer, vous for the shop. No ordinary space before a colon, « ! », « ? » or « F », U+202F between digits, no straight apostrophe.
4. **Brand.** Source Sans 3 alone in the SVGs, with tabular figures. Every colour is a token of `design/reference/brand/tokens/mon_bro.json` but the thin lines', the same as handoff 6's (its D16). No sunshine.
5. **No photographs, nothing fetched.** No image, script, link or external address in the SVGs.
6. **Privacy** (T8, T9, T10). Nothing of the customer on the shop's five pages: no name, no word of theirs, no photo and no hint of one. No phone number anywhere: the payout account shows its last two digits.
7. **The rules of money.**
    - « Simulation — aucun argent réel » is on the 12 frames, in the same style (T44).
    - « remboursés » and « Remboursement confirmé » are on frame 6 alone; frame 2 names no refund confirmed (T34, T41).
    - Paid, coming back and left to pay are three lines, never one sum (T38). Nothing says that a deposit is lost (T43).
    - The sums agree: 40 000 + 120 000 + 20 000 = 180 000; 120 000 + 45 000 = 165 000; the two blocked sales make 20 000.
    - No page offers to pay again (T33).
8. **Simple** (the founder's word of 23 December 2026, ADR-067): one filled button a page at most, lists without boxes, each fact once. Beyond the brief's words, the frames add a page's header (« Mes paiements ») and one label, « Moyen de paiement ».
9. **The four questions,** as `NOTES_ET_DECISIONS.md` answers them:
    - **Which payment needs attention:** its last line is in bolder letters (« Paiement en vérification », « Remboursement à vérifier · 6 000 F CFA »); the two others stay in plain text. No badge, no colour.
    - **Under way or confirmed:** a clock beside « Remboursement en cours », a tick beside « Remboursement confirmé », with « 5 000 F CFA remboursés » and its hour. The words carry it; the icon helps.
    - **The shop's money:** the parts are set in a little under their total, a thin line closes each group, and the two sums that aren't the shop's stand after the last line.
    - **The simulation's line:** right under the header or the greeting, before any amount, in the secondary style. Taking it away moves nothing.

## Differences for the build (none blocks the delivery)

The rule wins until the founder decides; each is for the slice that builds the state.

- **D1. Espace Pro's five pages have no tab bar and no way back.** The build keeps the five tabs and the way back that its inner pages have today, as handoff 6's D1 did.
- **D2. Accueil.** The two prices have no chevron; the build keeps today's lines. The payment's card has empty room under « Suivre ce paiement »; the build closes it. The simulation's line is there only while the card is.
- **D3. Lines that open a page.** Those of « Mes paiements » and « Compte de versement » have no chevron. The build adds the one the app's lists have (handoff 6's D8).
- **D4. The payment's facts are written two ways.** Frame 3 gives « Acompte », the day and « Réseau A » bare; the others label « Moyen de paiement » and « Référence ». The build writes them one way on every state: the product, the shop and its zone, the day and hour, then « Moyen de paiement » and « Référence », labelled.
- **D5. A dash for the network and the reference** on frames 4 to 7: the brief gave them for one payment only. The build shows the payment's own, and no line for what isn't known.
- **D6. The filled button stands in the page.** The build puts it where the app has it, in the bar at the foot, so it's always in reach.
- **D7. « Bloqué »: the chevron pushes its amount** out of the column. The build keeps the three amounts aligned.
- **D8. Words that break badly.** « bidon de 5 / L »: the build keeps the catalog's no-break space between a number and its unit (T48; handoff 6's D13).
- **D9. What no frame shows, and the build must.** Fees, on a line of their own when there are any (T38); the date a refund is expected, when the partner gives one (ux §15); the hour of the last refresh when the page is read offline (T52).

## Not checked here

- 48-point targets and spoken labels: the slices check them on what they build.
- 320 points and 200 % text: the brief asked for 390 points alone; each slice shoots both.

## What the PR did

- **Unpacked** the export as delivered (34 files, compared with the unpacked original).
- **Named the files:** `design/reference/screens/<slug>.png`, the delivered PNG as it is. None replaces an older one.
- **Marked the states** in `design/reference/INVENTORY.md`: the 12 rows `requested 7` are `received 7`, each with its frame's file and key, and the differences above that touch it.

## The files

Each delivered PNG, as it is in `design/reference/screens/` (width × height in pixels, at 2×):

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B04 / Paiement en attente | `screens/B04-paiement-en-attente.png` (780×1688) | `4e8d75d854d7d7b2` |
| F02 | B28 / Mes paiements | `screens/B28-mes-paiements.png` (780×1688) | `b384669fd8f68c66` |
| F03 | B28 / En attente | `screens/B28-en-attente.png` (780×1688) | `e17ce52142456dcf` |
| F04 | B28 / Confirmé | `screens/B28-confirme.png` (780×1688) | `b4fd404f3a66e5b0` |
| F05 | B28 / Remboursement partiel | `screens/B28-remboursement-partiel.png` (780×1688) | `96b2a4988be36667` |
| F06 | B28 / Remboursement confirmé | `screens/B28-remboursement-confirme.png` (780×1688) | `2a40a0baaa08c97c` |
| F07 | B28 / Contre-passé ou en retard | `screens/B28-contre-passe-ou-en-retard.png` (780×1688) | `7c1132e7edfbd57f` |
| F08 | M18 / Vue d'ensemble | `screens/M18-vue-d-ensemble.png` (780×1688) | `bec0d16592175b2f` |
| F09 | M18 / Bloqué | `screens/M18-bloque.png` (780×1688) | `103fbaafcb547c63` |
| F10 | M18 / Compte de versement | `screens/M18-compte-de-versement.png` (780×1688) | `a22d04176cf21a95` |
| F11 | M19 / Preuves | `screens/M19-preuves.png` (780×1688) | `63fbb0a1e4ec7a5a` |
| F12 | M19 / Décision | `screens/M19-decision.png` (780×1688) | `aeb0f411c2f522bc` |
