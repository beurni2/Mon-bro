<!-- A transcription of the founder's six-page Mon_Bro_Brand_Guide_V1.pdf (docs/reference/v1-handoff/brand/), word for word, page by page, checked against the PDF's text on 5 December 2026. The pictures are not redrawn: each page names the brand files it shows, which live in design/reference/brand/. Cite it by page, as "brand p3". -->

# Mon Bro brand guide V1

## Page 1 · Cover

BURKINA FASO / IDENTITÉ VISUELLE · BRAND GUIDE / V1

The wordmark "Mon Bro" in sunshine on forest (`design/reference/brand/logos/Mon_Bro_Wordmark_Cream.svg` shows the reversed artwork; the cover sets it in sunshine).

Cherche mieux. Compare les prix.
**Paie moins, ensemble.**

Buyer app / Espace Pro / Founder Studio / Public web

## Page 2 · Logo system: the Mon Bro signature

Two clipped price-tag shapes form the B. Its silhouette sits in the second word of Mon Bro and identifies the app at small sizes.

Shown: the primary wordmark (`logos/Mon_Bro_Wordmark_Forest.svg`) and the app icon (`icons/Mon_Bro_App_Icon.svg`).

| Wordmark | Clear space | Small placements |
|---|---|---|
| Use forest on cream or white. On dark forest use the supplied cream artwork. The black master supports single-ink printing. | Leave at least one quarter of the B height on every side. Keep the wordmark at least 96 logical pixels wide in the interface. | Use the B at 20 logical pixels and above for in-app branding. Use the dedicated favicon for 16 px. In prose write Mon Bro. |

## Page 3 · Design tokens: color and type

Use the forest action color throughout the product. Product type and payment status both carry an explicit label.

| Token | Value | Use |
|---|---|---|
| Forest | #14533C | Primary actions |
| Sunshine | #FFD447 | Collective offers |
| Cream | #FAF8F2 | Screen canvas |
| Coral tint | #FBE0D6 | Buyer interest |
| Ink | #172D25 | Prices and copy |

**Prices and interface.** Shown: "12 000 F" over "Prix collectif provisoire". Use tabular figures and keep the currency with the amount. Show branch and pickup terms nearby.

**Source Sans 3 / system sans fallback.**

| Role | Size / line height |
|---|---|
| Primary amount | 32 / 38 px |
| Screen title | 28 / 34 px |
| Section | 20 / 26 px |
| Body | 16 / 24 px |
| Secondary | 14 / 20 px |

White on forest 9.00:1 · Ink on cream 13.75:1

The full token set, with the soft and secondary values, the spacing scale, the radii and the touch target, is `design/reference/brand/tokens/mon_bro.json` and `mon_bro.css`.

## Page 4 · French voice: how Mon Bro speaks

Use tu with buyers and vous or a neutral verb with merchants. Name the next action, the branch and the amount whenever money is involved.

| Product | Line | What it does |
|---|---|---|
| Trouve-moi ça | Les boutiques cherchent pour toi. | A buyer sends a request. Eligible merchants answer privately. |
| Le Prix du Jour | Compare les prix des boutiques. | Show the pack, price and time of the merchant's last confirmation. |
| Les bons plans | Ensemble, payons moins. | A Plan d'achat gathers interest. A Plan d'offre displays actual terms and its own paid count. |

**Copy at the point of commitment**
- « Ajouter Ouaga 2000 à ce plan ? » Saves a pickup choice for one buying plan.
- « Payer 3 000 F CFA » Starts a separate mobile-money authorization.

## Page 5 · Applications: brand in the product

Use the mark at entry points. Let product names, prices and pickup terms lead on transaction screens.

| Buyer Home | Shared Plan d'offre | Founder Studio |
|---|---|---|
| A small B sits beside the greeting. | The wordmark identifies the public page. | A reversed wordmark identifies the operator rail. |

The three pictures are crops of the UI/UX specification's renders: B04 (`design/reference/ux-v1/B04-entree.png`), W01 (`W01-campagne.png`) and S10 (`S10-remboursement-bureau.png`). The W01 crop shows a real branded product photograph, which is a stand-in (`design/reference/README.md`).

For a WhatsApp preview, share the product, branch, confirmed count, price label and snapshot time. Refresh the live price when the recipient opens the link.

## Page 6 · Asset handoff: use the supplied masters

The handoff includes editable SVG artwork, platform exports and shared tokens. Keep the artwork proportional when resizing.

| Folder | What it holds |
|---|---|
| Logos, `brand/logos/` | Outlined wordmark and standalone B in forest, cream and black. Transparent PNGs accompany the scalable SVGs. |
| App icons, `brand/icons/` | Full-bleed 1024 px master, iOS AppIcon set, Android adaptive and monochrome resources, web icons, favicon and web manifest. |
| Interface tokens, `brand/tokens/` | JSON and CSS share the same color names. The JSON also carries the type scale, spacing, corner radii and touch-target size. |
| Share artwork, `brand/templates/` | Use the editable share templates for both plan types. Replace the product, branch or creator, price and snapshot time. Only the offering-plan preview carries a paid count. |
| Specifications, `specifications/` | The build and UI/UX files define behavior. Use "Mon Bro" as the buyer-facing app name. Espace Pro and Founder Studio retain their role names. |

In this repository the brand folders are in `design/reference/brand/`, and the bundle as delivered is in `docs/reference/v1-handoff/`.

