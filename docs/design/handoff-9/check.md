# Handoff 9: the check of Claude Design's delivery

Checked by the app lane on 28 December 2026, against the brief the founder pasted (`brief.md` beside this file) and `docs/DESIGN-HANDOFF.md`. It builds no screen, and it doesn't start Stage 7. It enters the repository, as `docs/design/handoff-9/`, with Stage 7's app plan.

## The file

The founder sent the export at 08:19 UTC on 2026-12-28. It's kept as it arrived, outside the repository, in the project's `design/handoff-9/exports/` folder.

| File | SHA-256 | Size | Entries | Unpacked |
|---|---|---|---|---|
| `Mon_Bro_Design_Handoff_9_Plans_d_achat.zip` | `2434a972aae4400a2cb949622af14620a1bdece2578dc41752d4edaaad7c2aff` | 3.0 MB | 37 | 3.9 MB |

- No links, absolute paths, climbing paths or `.git`, so nothing was skipped.
- `manifest.json` (13 frames), `README.md`, `NOTES_ET_DECISIONS.md`, one PDF of 13 pages (no script, no link), `png/frames/` at 2×, `svg/frames/` with editable text, `ajouts-locaux.json` (one colour, `#C9D8CE`, for the thin lines, as in handoff 8), and `make_frames.py`, which nobody ran here.
- `fonts/` (three files) and the wordmark are byte for byte handoff 8's.

## What was checked

1. **Every frame the brief names is there:** 13, titled and slugged exactly as the brief, in its order.
2. **Sizes.** Every PNG is 780 pixels wide, twice 390 points. Under each screen, a band of 46 points holds the state's title: a comparison leaves it out.
3. **Words and amounts** (a script over the SVGs' text). Every quoted word and every amount of the brief is on its frame. Three quotes aren't drawn, and shouldn't be: leaving's two sentences (frame 7) and « Je participe · 20 000 F CFA » (frame 8, already pressed). No word was added. No-break spaces and apostrophes are right on every line.
4. **Brand.** Source Sans 3 alone. Every colour is a token but the thin lines' and the title band's white. No image, script or outside address in the SVGs.
5. **Privacy** (T8 to T10). No member's name but the plan's creator's; no list of members, no one's zones, no phone. The shop sees counts alone.
6. **Interest is never taken for a payment.** « acheteurs intéressés » and « paiements confirmés » are never added or side by side as one figure. « Prix souhaité » is on no yellow; the only sunshine is frame 8's provisional price. « Simulation — aucun argent réel » is over every list that holds a paid offer (T44).
7. **Figures.** Frame 8's prices fall as buyers rise, 6 + 4 reaches the next price, the deposit is under the lowest price (T31). The days of the week are December 2026's.
8. **Simple** (ADR-067): at most one filled button a page, no badge, no box around a list. Coral isn't used, as the brief allowed.

## The four questions, as answered

- **Nothing is sold yet (B15):** by its words alone. Claude Design says plainly that the list doesn't state that joining is free, and offers one line for it, « Rejoindre un Plan d’achat est gratuit. », not drawn. Default: left out. The plan's page says « Aucun paiement pour rejoindre ce plan. » just above the button, when it matters.
- **The hoped-for price (B34):** once, in the plan's head, pale label; each offer names its own two prices.
- **Created, joined, paid (B35):** three titles and thin lines; only the paid part has « Tu participes » and « paiements confirmés ».
- **Zones that overlap (M23):** the sentence comes before the four numbers instead of after them. Better than the brief: kept.

## The two open choices

- **No end date.** The pages read well without one, and a date would be one more line on B15, B33 and B34. Its cost: a plan its creator forgot stays in the list, and shops answer buyers who may have bought elsewhere (ai §9.2 speaks of an expiry). For Stage 7's plan, a question with a default: none shown; whether the server closes a plan left alone for long is the founder's to say.
- **« Mes plans » as one page in three parts** (ux §09 has three views). It works: the three parts fit one screen with one plan each, and nothing paid looks like something wanted. With many plans the page gets long: « Participations payées » would then be far down. Default: one page; an empty part isn't shown.

## Differences for the build (none blocks the delivery)

- **D1. B15's two sides** are drawn as two outlined buttons: the app's one segment stays (handoff 8's D1). « Mes plans » is on both sides.
- **D2. Lines that open a page** have no chevron (B15, B33, B34, B35, M23): the build adds the app's.
- **D3. B34 / Propositions doesn't name its product.** The brief left it out. The build puts the product, its condition and who started the plan above « Plan rejoint », in B33 / Détail's own lines.
- **D4. B33 / Clôturé says « Plan fermé » under five lines.** The build puts it first, where B34 has « Plan rejoint ».
- **D5. « Les offres des boutiques restent ouvertes. »** is false once they have ended. The build says it only while one is open.
- **D6. B34 / Ajouter une zone** has its question in the page and its two answers in the bar: on a phone the answers can show without the question. The build keeps them together and brings them into view, as B20's cancellation does (handoff 8's D10).
- **D7. M23 / Demandes changed a buyer's request too:** no card, and « Neuf » in place of « 1 article · Neuf ». One piece each is a rule of Plans d'achat alone. The request keeps its card and its quantity, and the plan's line takes the same card.
- **D8. The product's name** is 16 points on B33 / Détail and 20 on B33 / Mon plan and M23 / Répondre: the build has one size.
- **D9. The notes ask to keep the simulation line's room** when it isn't there. The build doesn't: the line is there or not from the first drawing.
- **D10. Words the frames don't have,** for the plan's list: the button of frame 6 with one zone and with none, « 1 acheteur intéressé », « Aucun acheteur intéressé pour le moment ».
