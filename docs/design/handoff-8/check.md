# Handoff 8: the check of Claude Design's delivery

Checked by the app lane on 26 December 2026, against the brief the founder pasted (`brief.md` beside this file) and `docs/DESIGN-HANDOFF.md`. It builds no screen: each slice of `docs/plans/stage-6-app.md` builds its own from these frames.

## The file

The founder sent the export at 06:28 UTC on 2026-12-26. It's kept as it arrived, outside the repository, in the project's `design/handoff-8/exports/` folder.

| File | SHA-256 | Size | Entries | Unpacked |
|---|---|---|---|---|
| `Mon_Bro_Design_Handoff_8_Plans_d_offre.zip` | `ebcb7327235d02dc1657e4cadf83f6e97a43416e427736562d527b6c31a6b289` | 5.1 MB | 45 | 6.5 MB |

- No links, absolute paths, climbing paths or `.git`, so nothing was skipped.
- What it holds:
    - `manifest.json`: the 17 frames, each with its title, slug, day and hour, size, PNG and SVG;
    - `README.md` and `NOTES_ET_DECISIONS.md`: the answers to the brief's four questions, the differences and what the frames don't prove;
    - `Mon_Bro_Handoff_8_Plans_d_offre.pdf`: one page per frame, 17, no script;
    - `png/frames/`: one PNG per frame at 2×; `svg/frames/`: the same with editable text;
    - `fonts/` and `references/`: Source Sans 3 with `OFL.txt` and the forest wordmark, byte for byte handoff 7's;
    - `ajouts-locaux.json`: one colour, `#C9D8CE`, for the thin lines, kept apart from the brand's as the brief asked;
    - `make_frames.py`: the Python that drew the frames. Nothing in the repository runs it, and nobody ran it here.

## What was checked

1. **Every frame the brief names is there:** 17, titled and slugged exactly as the brief and in its order.
2. **Sizes.** Every PNG is 780 pixels wide, twice 390 points. 15 screens are 844 points high; B20 / Acompte confirmé is 942 and B20 / Annuler ma participation 1,046. The state's title is a band of 46 points under each screen, outside it: `screens/` gets the PNG as delivered, and a comparison leaves the band out.
3. **Words and amounts.** Every quoted word and every amount of the brief is on its frame (a script over the SVGs' text); « Bientôt » has gone from Accueil, as asked. Tu for the buyer, vous for the shop. No-break space before « ! », « ? », « : », « ; », « F » and « h », U+202F between digits, no straight apostrophe on a screen. Beyond the brief's words, four appear: « Au prix provisoire » and « Au maximum » (the brief asked for words there), « Acheteurs » and « Prix » (the heads of M13's two columns, which Claude Design asks the founder to accept). « Neuf » is on the rice's page too, where the brief didn't ask for it (D6).
4. **Brand.** Source Sans 3 alone in the SVGs. Every colour is a token of `design/reference/brand/tokens/mon_bro.json` but the thin lines' and the title band's white.
5. **No photographs, nothing fetched.** No image, script, link or external address in the SVGs. « Pas de photo » everywhere a product's photo goes.
6. **Privacy** (T8, T9, T10, T13). No buyer's name on the shop's six pages, only counts. No other buyer on the buyer's pages. The pickup code stays hidden on B23. No phone number: the payout account shows its last two digits. The counter's « 123456 » is the picture's.
7. **The rules of money and price.**
    - « Simulation — aucun argent réel » is on 16 frames, and not on M13 / Produit et stock, as asked (T44).
    - « Prix collectif provisoire » is on the frames before the close alone, « Prix final » on those after it alone (T37). « remboursé » is on none (T34, T41).
    - Paid, coming back and left to pay are three lines, never one sum (T38). Nothing says that a deposit is lost (T43).
    - The sums agree with T39: 13 500 − 3 000 = 10 500; 15 000 − 3 000 = 12 000; 10 000 − 3 000 = 7 000; 14 000 − 12 000 = 2 000; 30 × 3 000 = 90 000; 30 × 7 000 = 210 000. So do the counts: 17 + 3, 18 + 2 and 62 + 13 reach the next price; 24 confirmed + 3 being paid + 3 free = 30.
    - Every price given to the shop is one T31 accepts: they fall as the buyers rise, the first starts at one buyer, the deposit is under the lowest price.
    - The days of the week are December 2026's.
8. **Sunshine** is behind a provisional price alone, once a page, and on none of B15's three.
9. **Simple** (the founder's word of 23 December 2026, ADR-067): one filled button a page, lists without boxes, no badge, no moving countdown.
10. **The four questions,** as `NOTES_ET_DECISIONS.md` answers them:
    - **Two prices without a box (B15):** each plan is a row between two thin lines; the two prices are aligned on the right with their names on the left, « Maximum » in bolder letters than the provisional price.
    - **Where the price is, and that it isn't final (B16):** the largest figure is named « Prix collectif provisoire »; « Encore 3… » says the next one; « Maximum », « Actuel » and « Objectif » are written at the end of their lines.
    - **The box as a promise (B17):** the first person, the maximum in the sentence, and why the button waits just above it.
    - **The ladder before any error (M13):** two columns with their heads, buyers going up and prices going down.

## Differences for the build (none blocks the delivery)

The rule wins until the founder decides; each is for the slice that builds the state.

**For the buyer**
- **D1. B15's two tabs** are drawn as two outlined buttons; the build keeps the app's one segment, filled on the chosen side. « Plus on est nombreux, moins on paie. », under the title today, isn't drawn: it stays on the empty page alone.
- **D2. Lines that open a page** (B04, B15) have no chevron. The build adds the one the app's lists have (handoff 7's D3), by the name on B15. B15's photo box is the app's own, 92 points wide where F02 draws 54: its words are 12 points at least, and a photo's kind (« représentative ») must fit under it.
- **D3. Empty room under a one-line name** (B15, B16, B20, M13 / Produit et stock): the frame keeps a second line's place. The build closes it.
- **D4. Words that break badly.** « sac de 25 / kg », « 7 000 F / CFA »: the build keeps the no-break spaces the app already has (T48).
- **D5. The collection's hour** is missing on B16 / Paiement intégral (« Retrait du 7 décembre au 12 décembre ») and there on the others. The build always says it.
- **D6. « Neuf » on a bag of rice** (B16 / Paiement intégral) isn't the brief's. The build says a condition where the app's other pages do.
- **D7. The box of B17** holds a link. The build makes « les conditions du plan » its own 48-point target, which doesn't tick the box, and reads the whole sentence aloud for the box.
- **D8. « Prix fixé le 4 décembre, au plus tard à 18:10. »** (B21, 18:12) is a promise read after it was kept, and one the close can't keep: with a payment still unknown, the price is set once the ten minutes are over (spec §12). Claude Design's notes ask for that very check. The build says before the close « Le prix est fixé vers 18:10, une fois les derniers paiements vérifiés. », and once the price is final its real hour, « Prix fixé le 4 décembre à 18:06. » (FQ137).
- **D9. B23's shop card** leaves an empty place where the app has « Voir la boutique », and drops the landmark and the closed day. The build keeps the app's card, its « À retirer » and its clock.
- **D10. B20 / Annuler ma participation** asks in the page and has its two answers in the bar at the foot. The build puts them where B22 / Annuler has them, so both cancellations are asked in the same way. Its filled button takes the place of « Partager pour payer moins », so there's one at a time.

**For the shop**
- **D11. M13 / Paliers et paiement** draws « 1 » in a field. The first price always starts at one buyer (T31): the build writes it as text. « À partir de » is written, the number alone is typed.
- **D12. What the shop types and no frame shows on M13:** the deposit's amount (« Un acompte · 3 000 F CFA » is a figure, not a field), another price or one less, the end's day and hour, and the days of collection (drawn as lines to read). Nor does the third page say that buyers may cancel until the end (ux's M13.3). The build uses the app's own fields for an amount, a day and an hour; its words are FQ138, for the founder.
- **D13. M13's way back** from the second and third page isn't drawn. The build uses the one the app's other steps have.
- **D14. M17** leaves out « Saisissez ou collez le code en une seule fois. » The build keeps the counter's page as it is and changes its amounts alone.

- **D19. « Fin aujourd’hui à 18 h »** (M14): T48 keeps « aujourd’hui » for a price confirmed that day. The build writes the day, « Jusqu’au vendredi 4 décembre à 18 h », as every other page does.

**For both**
- **D15. What no frame shows, and the build must.** Fees, on a line of their own when there are any (T38); the day a refund is expected, when the partner gives one (ux §15); the hour of the last refresh when a page is read offline (T52); « Photo représentative » under a photo that isn't of the exact product (T71).

**Found by the plan's independent review**
- **D16. Accueil's other plan has one price alone** (B04: « Prix collectif provisoire · 12 500 F CFA »), as the brief asked. T28 and KD1 want the maximum and what is paid now beside it. The build uses B15's line on Accueil too.
- **D17. No way into « les conditions du plan » from the plan's page** (B16, B20): the frames have it on B17 alone, and the first page says nothing of cancelling (spec §11). The build adds the quiet link « Les conditions du plan » under the facts.
- **D18. B17 doesn't name the product** being paid for. The build puts its name first.
- **D20. « Partager pour payer moins »** (B20) is true as long as a lower price remains. Once the lowest is reached, the build says « Partager ».

## For the founder

Each is in `docs/QUESTIONS.md` with a default that stands until the answer; none stops the plan.

1. **The order of the plans in the tab** « Bons plans »: the soonest to close first, as drawn (FQ134).
2. **Two words more on M13,** « Acheteurs » and « Prix » above the two columns: yes (FQ138).
3. **A published plan doesn't change,** as drawn. The build specification (§10.2) lets a shop replace a plan's terms until a first payment starts (FQ136).
4. **The price's hour** (D8; FQ137).

## Not checked here

- 48-point targets and spoken labels: the slices check them on what they build.
- 320 points and 200 % text: the brief asked for 390 points alone; each slice shoots both.
- That shoppers and shops who read little understand the ladder: Claude Design says it itself, only trying with them can tell.

## What the PR did

- **Unpacked** the export as delivered into `design/reference/claude-design/handoff-8/` (45 files, each compared with the original by its SHA-256).
- **Named the files:** `design/reference/screens/<slug>.png`, the delivered PNG as it is. Five take the place of an older frame, which stays in its handoff's folder: B15 / Plans d'offre, B16 / Paliers / Acompte, B16 / Paiement intégral, B17 / Acompte / Consentement à donner and B21 / Prix final / Remboursement en cours (handoff 0's). B16 / Paliers / Acompte's two others, at 320 points and 200 % text, stay handoff 0's, older.
- **Marked the states** in `design/reference/INVENTORY.md`, `received 8`: 13 rows existed; four are new: B04 / Plan en cours, B20 / Annuler ma participation, B23 / Retrait d'un plan, M17 / Retrait / Acompte.

## The files

Each delivered PNG, as it is in `design/reference/screens/` (width × height in pixels, at 2×, its title's band included):

| Frame | Title | File | SHA-256 (first 16) |
|---|---|---|---|
| F01 | B04 / Plan en cours | `screens/B04-plan-en-cours.png` (780×1780) | `3a89b2f23df5bd8b` |
| F02 | B15 / Plans d'offre | `screens/B15-plans-d-offre.png` (780×1780) | `89e75f12383aa2d2` |
| F03 | B16 / Paliers / Acompte | `screens/B16-paliers-acompte.png` (780×1780) | `3a04410ee3640617` |
| F04 | B16 / Paiement intégral | `screens/B16-paiement-integral.png` (780×1780) | `c429a6f1279a2705` |
| F05 | B17 / Acompte / Consentement à donner | `screens/B17-acompte-consentement-a-donner.png` (780×1780) | `fa9614cb45583555` |
| F06 | B20 / Acompte confirmé | `screens/B20-acompte-confirme.png` (780×1976) | `af4ee8315ad10573` |
| F07 | B20 / Annuler ma participation | `screens/B20-annuler-ma-participation.png` (780×2184) | `2ff4bd624e22a9d8` |
| F08 | B21 / Prix final / Acompte | `screens/B21-prix-final-acompte.png` (780×1780) | `9159794c6b968a83` |
| F09 | B21 / Prix final / Remboursement en cours | `screens/B21-prix-final-remboursement-en-cours.png` (780×1780) | `9a139147ba47df9c` |
| F10 | B21 / Minimum non atteint | `screens/B21-minimum-non-atteint.png` (780×1780) | `5009efbd1ca30121` |
| F11 | B23 / Retrait d'un plan | `screens/B23-retrait-d-un-plan.png` (780×1780) | `b118d72f4a7e2cfd` |
| F12 | M13 / Produit et stock | `screens/M13-produit-et-stock.png` (780×1780) | `37b14034d7f47aa2` |
| F13 | M13 / Paliers et paiement | `screens/M13-paliers-et-paiement.png` (780×1780) | `6ce299df40f29ef7` |
| F14 | M13 / Conditions et aperçu | `screens/M13-conditions-et-apercu.png` (780×1780) | `941613e29d445a95` |
| F15 | M14 / En cours | `screens/M14-en-cours.png` (780×1780) | `6582a6ebf412a48c` |
| F16 | M15 / Réussi | `screens/M15-reussi.png` (780×1780) | `1df5360c822f37c9` |
| F17 | M17 / Retrait / Acompte | `screens/M17-retrait-acompte.png` (780×1780) | `2a2e8f859b0de555` |
