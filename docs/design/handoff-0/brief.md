# Design handoff 0: the component sheet and the key screens

Written with the starter pack on 5 December 2026 (`docs/DESIGN-HANDOFF.md`, "The handoffs so far"); its rules and item 3b capitalise the product names since 7 December 2026 (FQ27, ADR-030). The founder pastes the block below into a new Claude Design project, with the 24 files of the `attach` folder of `mon-bro-claude-design-docs.zip` attached: the three PDFs and the brand's files. The zip's `handoff-0-paste-this.txt` holds the block alone, and his guide says how.

```
Design handoff 0: Mon Bro's component sheet, and the key screens corrected

Mon Bro is a French-language marketplace app for shoppers and shops in Burkina Faso: Android first, iOS too. Shops work in a professional mode inside the same app (Espace Pro). The founder runs operations from a web console (Founder Studio). Public web pages let a campaign, a buying plan or a shop be shared on WhatsApp. "Cherche mieux. Compare les prix. Paie moins, ensemble."

The brand is final and supplied. Use it exactly; don't redraw or extend it.

Attached:
- Mon_Bro_Brand_Guide_V1.pdf and the brand's files: the outlined wordmark and the B symbol in forest, cream and black (Mon_Bro_Wordmark_* and Mon_Bro_Symbol_*, each as SVG and PNG), the app icon (Mon_Bro_App_Icon.svg and its 1024-pixel PNG), mon_bro.json and mon_bro.css (every colour, the type scale, spacing, radii and the 48-point touch target), the two share cards (Mon_Bro_Share_Buying_Plan and Mon_Bro_Share_Offering_Plan, SVG and PNG) and Mon_Bro_Brand_Preview.png.
- Mon_Bro_Marketplace_UI_UX_Design_Specification_V1.pdf, the screen specification: navigation (§01), visual language (§02), components (§03), accessibility (§22), copy and status rules (§23), and the screen families (§24 to §27). Its pictures are reference renders: follow their layout, hierarchy and copy, not their pixels. They were drawn with a fallback font instead of Source Sans 3, their fan photograph is a real brand's product picture that must not appear, and a few of them break the specification's own rules (listed in Part 2).
- Mon_Bro_Marketplace_Build_Specification_V1.pdf, for what a screen means when the UI/UX specification isn't enough.

PART 1: THE COMPONENT SHEET
One sheet, or one sheet per group, drawing every component below in each of its states, at 390 points wide (Studio's at 1280). Name each component and state on the sheet.
1. Type and colour. The type roles in Source Sans 3 with tabular figures for amounts: amount 32/38, title 28/34, section 20/26, body 16/24, secondary 14/20, and the compact tab label 12/16 that §02 allows. The colour tokens with their roles: forest for actions; cream canvas and surface; ink and secondary text; sunshine and its soft tint for Plans d'offre and provisional prices; coral and its soft tint for Plans d'achat and interest; critical red; the control edge; the focus ring with its 2-point offset.
2. Buttons and the action dock (§03): primary, secondary and text buttons. States: ready; pressed; submitting, at the same width, busy, "Paiement en cours…"; disabled, with the reason beside the unmet condition. The dock: one action naming its verb and amount ("Je participe · 3 000 F"), with an optional secondary action ("Partager pour payer moins").
3. Opportunity cards (§03), one per price type. Each shows its type label, the exact product or variant, the branch and zone, the amount with its descriptor, availability and the relevant time:
   a. Offre privée: model, total for the quantity, branch · zone, condition, warranty, expiry.
   b. Prix du Jour: the exact pack with its brand ("Riz parfumé · Marque du Marché · sac de 25 kg"), branch · zone, price, "Confirmé aujourd'hui à 08:40", availability. Also the range card ("14 000–15 000 F · 3 boutiques · même référence").
   c. Plan d'offre: product photo or the missing-photo state, "Prix collectif provisoire", the accepted maximum, the upfront amount, the objective, "24/30 paiements confirmés", branch · zone, closing time.
   d. Plan d'achat: the "Plan d'achat" badge, product, "Plan lancé par Debby", "47 acheteurs intéressés", "Prix souhaité · 110 000 F", "3 propositions de boutiques".
4. Amount summary (§03): ordered rows for principal, fees and total; one emphasized amount; whole francs right-aligned; "15 000 F CFA".
5. Branch and zone selector and its sheet (§03): location icon, current scope ("Mes 3 zones", "Gounghin et Pissy"); the sheet with city, selected zones, search, an empty result, Apply and Cancel, and a temporary addition marked "Pour cette recherche".
6. Tier progress (§03, §11): every threshold and its price; the current tier marked with text ("Actuel") and a distinct marker; "17/30 paiements confirmés"; the minimum; "Encore 3 acheteurs pour atteindre 12 000 F !". Also its stacked form for narrow widths and 200% text.
7. Status panel (§03, §13): icon, concise state, consequence, timestamp or reference, and the permitted action. Draw "Paiement en vérification", a failed payment, "Remboursement en cours", "Remboursement confirmé", closing ("Vérification des derniers paiements"), "Minimum non atteint", sold out ("Toutes les places sont prises pour le moment") and "Prix final".
8. Selection and consent (§03): checkboxes, radios and chips, selection marked by label, border and check, never colour alone. Financial consent unchecked by default, then checked, with the reason beside an unchecked one.
9. Product media (§03): the 4:3 gallery, the labelled missing-photo state ("Photo du produit"), loading, and the tap-to-zoom affordance.
10. Inputs: text; amount ("150 000 F CFA"); the phone number with its +226 prefix and the masked destination; the six-digit code in segments that paste as one value. States: default, focus, error with its inline message and the error summary of a long form, and disabled.
11. Navigation (§01): the buyer's tab bar (Accueil · Recherches · Bons plans · Moi); Espace Pro's tab bar (Accueil · Demandes · Offres · Ventes · Boutique) with its header showing the business and the active branch; the Plans d'offre / Plans d'achat segmented control; the top bar with Back; a sheet.
12. Feedback (§22): a list skeleton; the offline banner with the last refresh; a first-use empty state against a filtered empty one ("Effacer les filtres"); an error with retry and reference; a brief confirmation ("Ajouté aux favoris", "Référence copiée").
13. Studio (§19, §20): the rail; a queue table with filters and sortable rows; a record with its evidence and actions panel; a masked reference with copy; the review panel before a consequential action; the two empty queues ("Aucun dossier à traiter", "Aucun résultat pour ces filtres"). At 1280 points, and stacked at 390.
14. The public page's header with the wordmark, and the "Continuer dans Mon Bro" block (§21).

PART 2: THE KEY SCREENS, CORRECTED
Redraw each render below with the component sheet, keeping its layout and copy except where noted. Title each frame exactly as listed.
1. "B04 / Entrée" (render p7, left): the Plan d'offre card shows its maximum and upfront amount; its count reads "24/30 paiements confirmés".
2. "B04 / Suite" (p7, right): the rice card names its brand and pack, and shows when its lowest price was confirmed.
3. "B09 / Comparer" (p9, right): each offer also shows its charges, availability and expiry; the active tab is Recherches.
4. "B11 / Plusieurs prix" (p11, left): each row shows availability, and "Aujourd'hui à 08:40".
5. "B15 / Plans d'offre" (p13, left): each card shows its maximum and upfront amount, and "paiements confirmés".
6. "B15 / Plans d'achat" (p13, right).
7. "B16 / Paliers / Acompte" (p20, left): the missing-photo state replaces the product photograph.
8. "B16 / Paiement intégral" (p21, right): the same.
9. "B16 / Paliers / Acompte / 320": item 7 at 320 points wide.
10. "B16 / Paliers / Acompte / 200 %": item 7 with text at 200%.
11. "B17 / Acompte / Consentement à donner": item 12 with consent unchecked and the reason beside it, "Payer 3 000 F CFA" disabled.
12. "B17 / Acompte / Consentement accepté" (p20, right).
13. "B19 / Paiement en vérification" (p23, left).
14. "B21 / Prix final / Remboursement en cours" (p23, right): see question 1.
15. "B33 / Détail" (p14, left): "Prix souhaité" in the Plan d'achat colours (soft coral), not sunshine.
16. "B34 / Propositions" (p14, right): each proposal names its product and condition, maximum, provisional price, upfront amount and "Clôture le 5 décembre à 18 h".
17. "B34 / Hors de tes zones" (p18, left): the notice not in sunshine; see question 1.
18. "B35 / Mes plans" (p15, right): the selected chip marked by label, border and check.
19. "M04 / Tableau de bord" (p16, left): pickups, exceptions and unanswered requests first, then the three commercial actions; Espace Pro's tab bar.
20. "M08 / Confirmer mes prix" (p27, left): each row names its brand and pack.
21. "M17 / Retrait / Acquittement" (p27, right).
22. "S10 / Remboursement / Bureau" (p29), at 1280×800: the rail follows question 3, and the existing instruction carries its own reference, distinct from the case's RF-1028.
23. "W01 / Campagne" (p30): the missing-photo state; the maximum and upfront amount visible.

CONTENT
The specs' fixtures only: Ben, Debby, and the shops the renders name (Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000). Today is Wednesday 2 December 2026 in Ouagadougou. The fan campaign closes on 4 décembre à 18 h, with pickup du 5 au 7 décembre. Amounts as the renders give them. No product photograph anywhere: use the missing-photo state. Never a real, stock or generated photograph.

RULES
Tu with buyers, vous or a neutral verb with shops and Studio (§23). The specifications' exact strings, with one change the founder decided: Plan d'achat, Plan d'offre and Prix du Jour are always capitalised, mid-sentence and in the plural too, where the renders write them in lower case ("Les Plans d'offre", "Créer un Plan d'achat", "Voir le Plan d'offre", "Confirmer mes Prix du Jour"). Amounts as "15 000 F CFA" with narrow no-break spaces. Dates with the day and hour. Touch targets of at least 48 points; text that stacks and wraps at 200%; meaning never by colour alone (§22). Coral #E05C48 is under 4.5:1 contrast on every surface, so it never carries body-size text. No phone status bar.

QUESTIONS TO ANSWER IN THE DESIGN
1. Sunshine outside Plans d'offre. The renders also use it for a price range (B11), a notice (B34), a refund (B21) and a status badge (S10), but the brand gives sunshine to collective offers and provisional prices. Propose one consistent treatment for notices and money statuses with the existing tokens, and use it in Part 2.
2. The count on a Plan d'offre. B16 says "17/30 paiements confirmés"; Home, B15 and the share card say "acomptes confirmés" for a deposit campaign. The frames use "paiements confirmés" everywhere. Say if you'd recommend otherwise.
3. Studio's menu. §01 lists Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres; the S10 render's rail differs. Propose the rail within §01 and §19.
4. Where coral #E05C48 itself appears, given it can't carry body text.

EXPORT
A .zip holding: a PNG at 2× of every frame and sheet; a PDF or SVG with editable text of the same; the fonts used (Source Sans 3 is under the SIL Open Font License); and, if you add any token, a JSON naming it, kept apart from the brand's tokens.
```

**Where the result goes.** Once Claude Design delivers, the founder sends it to Claude Code by one of the routes in `docs/DESIGN-HANDOFF.md`, "How frames come back": from Claude Design to Claude Code on the web, in a session on `beurni2/Mon-bro`, naming "handoff 0"; or by attaching the export in the app thread once it has started. An export over 25 MiB can't go through GitHub's upload page. The app lane checks it into `docs/design/handoff-0/check.md` and brings it in through its own design PR.
