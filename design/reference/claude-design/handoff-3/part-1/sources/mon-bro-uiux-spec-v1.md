<!-- Markdown edition of the founder's Mon_Bro_Marketplace_UI_UX_Design_Specification_V1.docx (docs/reference/v1-handoff/), converted with pandoc 3.1.3 on 5 December 2026. Its words were checked against the PDF edition (docs/reference/v1-handoff/specifications/). The only changes: each picture points at its named PNG in design/reference/ux-v1/ and the wordmark at the brand's own file, picture tables became plain paragraphs, and underline tags inside links were dropped. Cite it as "ux §11", by screen ("B16"), or by the PDF's page ("ux p19"). -->

MON BRO / PRODUCT DESIGN / V1

![Mon Bro wordmark](../design/reference/brand/logos/Mon_Bro_Wordmark_Forest.svg)

Marketplace UI and UX design specification

Design handoff for the French-language buyer app, Espace Pro, Founder Studio and public shopping pages in Burkina Faso.

![Three mobile screen excerpts show the Home page, Debby’s buyer plan and a merchant’s tiered fan offer.](../design/reference/ux-v1/cover-accueil-plan-achat-plan-offre.png)

## UNE NOUVELLE FAÇON D’ACHETER

Cherche mieux. Compare les prix. Paie moins, ensemble. Trouve ce que tu veux, compare les prix des boutiques et unis ton pouvoir d’achat à celui des autres.

## How to use this handoff

Use the visual references to establish hierarchy and French copy. Use the screen index to build every state, including empty supply, stale prices, unavailable stock and refunds. The release review gives the team thirteen end-to-end tasks to verify.

5 December 2026 • Companion to Marketplace Build Specification V1

READING GUIDE / V1

# Contents

Use the linked sections for requirements and worked screens. Sections 24–27 map all 72 active screen families to their entry points, actions and critical states.

| **01** [Navigation and entry points](#navigation-and-entry-points)                       | **16** [Branch work and commercial tools](#branch-work-and-commercial-tools)             |
|------------------------------------------------------------------------------------------|------------------------------------------------------------------------------------------|
| **02** [Visual language and layout](#visual-language-and-layout)                         | **17** [Campaign editor and counter handover](#campaign-editor-and-counter-handover)     |
| **03** [Components and interactive behavior](#components-and-interactive-behavior)       | **18** [At the shop counter](#at-the-shop-counter)                                       |
| **04** [Sign in zones and search](#sign-in-zones-and-search)                             | **19** [Founder Studio queues and casework](#founder-studio-queues-and-casework)         |
| **05** [Home and current retail prices](#home-and-current-retail-prices)                 | **20** [Refund investigation in Studio](#refund-investigation-in-studio)                 |
| **06** [Requests and competing private offers](#requests-and-competing-private-offers)   | **21** [Opening a shared opportunity](#opening-a-shared-opportunity)                     |
| **07** [Private budget and offer comparison](#private-budget-and-offer-comparison)       | **22** [Accessibility low data and recovery](#accessibility-low-data-and-recovery)       |
| **08** [Price comparison and private inquiries](#price-comparison-and-private-inquiries) | **23** [French copy and status rules](#french-copy-and-status-rules)                     |
| **09** [Creating and joining a buying plan](#creating-and-joining-a-buying-plan)         | **24** [Buyer screens B01 to B15](#buyer-screens-b01-to-b15)                             |
| **10** [Discover both types of plan](#discover-both-types-of-plan)                       | **25** [Buyer screens B16 to B35](#buyer-screens-b16-to-b35)                             |
| **11** [Campaign detail and checkout](#campaign-detail-and-checkout)                     | **26** [Merchant screens M01 to M23](#merchant-screens-m01-to-m23)                       |
| **12** [Campaign price and payment consent](#campaign-price-and-payment-consent)         | **27** [Studio and public screens](#studio-and-public-screens)                           |
| **13** [Payment recovery close and refunds](#payment-recovery-close-and-refunds)         | **28** [Prototype acceptance and field testing](#prototype-acceptance-and-field-testing) |
| **14** [A pending debit and a finalized price](#a-pending-debit-and-a-finalized-price)   | **29** [Design files and release decisions](#design-files-and-release-decisions)         |
| **15** [Personal records sharing and support](#personal-records-sharing-and-support)     |                                                                                          |

## Handoff conventions

B identifies buyer screens, M merchant screens, S Studio screens and W public pages. The illustrations use synthetic transactions. They show selected states, excerpts or screen regions where indicated. Production layouts must adapt to content, accessibility settings and device size.

For product behavior use the build specification. Proposed brand, layout and copy decisions are identified in the closing section.

01 / FOUNDATIONS

# Navigation and entry points

A shopper in Pissy can arrive with a product in mind, a need to check today’s price, or a link from a friend. Give each entry a direct path to the relevant product, the physical branch and the next decision.

## Surface navigation

| **Surface**        | **Persistent destinations**                                                      | **Navigation behavior**                                                                                                                                                                                                                        |
|--------------------|----------------------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Buyer mobile**   | Accueil · Recherches · Bons plans · Moi                                          | Accueil introduces three ways to shop. Recherches holds private individual requests, offers and alerts. Bons plans holds both collective plan types and Mes plans. Moi holds purchases, payments, refunds, savings, favorites and preferences. |
| **Espace Pro**     | Accueil · Demandes · Offres · Ventes · Boutique                                  | Switch modes from Moi. Show business and active branch in the header. Changing mode preserves the other mode’s place and removes its private data from view.                                                                                   |
| **Founder Studio** | Marchés, Catalogue, Boutiques, Demandes et offres, Finances, Litiges, Paramètres | Group operations by work queue. A deep link opens the record with its parent queue available. Hide actions outside the operator’s role.                                                                                                        |
| **Public web**     | Plan d’offre · Plan d’achat · Boutique                                           | Open the shared object directly. Demand pages show the desired product and price. Merchant pages show the actual terms and pickup branch.                                                                                                      |

## Back, resume and account gates

Top-level buyer tabs retain independent stacks, search input, filters and scroll. Use a full screen for an object with its own URL, financial history or multi-step task. Use a sheet for a bounded selection such as zones, sorting or size. Android system Back and the visible Back affordance dismiss the same layer. A payment provider redirect returns to the existing payment attempt.

A guest can browse and select temporary zones. Gate publishing a request, creating or joining a buying plan, reserving, creating a persistent alert or paying at the action. Use “Connecte-toi pour réserver”, preserve the object and quantity through sign-in, then refresh the offer. A changed price, quantity or branch requires a fresh review.

## Core journeys to prototype

Request → private offers → reservation → pickup. Exact pack → current prices or inquiry. Plan d’achat → choose pickup zones and join → compare linked Plans d’offre → review one concrete offer → mobile-money authorization → final price, pickup or refund.

02 / FOUNDATIONS

# Visual language and layout

Use the branch name, clearly labeled amount and available action as the visual anchors of every commercial screen. Use the Mon Bro wordmark on public web and Studio. Home pairs the B with the greeting. The yellow B on forest identifies the app on the launcher. Source art and export sizes are in the Mon Bro Brand Guide V1.

![Color samples for primary, canvas, text, merchant plans, buyer plans and critical status.](../design/reference/ux-v1/tokens-semantiques.jpg)

## Semantic color tokens

| **Token**                      | **Value**                      | **Intended use**                                                                                                                 |
|--------------------------------|--------------------------------|----------------------------------------------------------------------------------------------------------------------------------|
| **Forest / primary**           | \#14533C                       | Filled primary button with white text, active navigation, confirmed actions. Pair the state color with a label or icon.          |
| **Cream / canvas and surface** | \#FAF8F2 · \#FFFEFA            | Canvas and nested cards. Separate adjacent interactive rows with a boundary or visible spacing.                                  |
| **Ink / secondary text**       | \#172D25 · \#4C6255            | Titles, amounts, labels and supporting text. Keep explanatory financial copy at normal reading size.                             |
| **Sunshine / campaign**        | \#FFD447 · \#FFF0BD            | Campaign highlights and provisional pricing. Use dark ink on yellow. Reserve green for the action.                               |
| **Coral / buyer interest**     | \#E05C48 · \#FBE0D6            | Use pale coral for buyer-authored plans and interest badges. Keep explicit labels for interests and confirmed payments.          |
| **Critical / focus / control** | \#9D3024 · \#14533C · \#718577 | Use critical red with an error label. Use a visible focus ring with a 2-unit offset and a contrasting edge around form controls. |

## Typography and spacing

Production proposal uses Source Sans 3 or the system sans with tabular numerals for prices. Use the supplied wordmark with its clipped B and rounded lowercase letters. The visual references use a locally rendered sans fallback. Core type sizes in logical units are 32/38 for a primary amount, 28/34 for a screen title, 20/26 for a section, 16/24 for body, and 14/20 for secondary text. A compact tab label may use 12/16. Let larger user settings expand the layout.

Use a 4-unit spacing scale with 16–20 outer margins, 12–16 card padding and 24 between groups. Control radius 12, card radius 16, filter chips fully rounded. Icons use a 24-unit grid and a consistent outline. Pair icons with words wherever money, an unfamiliar feature or a destructive action is involved.

## Layout across devices

Use one column at 320–599 logical units. At 600–959, constrain forms to a readable column and optionally pair a list with detail. Studio at 960+ uses a rail, list/detail or record/evidence panel. At narrow web widths collapse the rail into labeled navigation and stack evidence after the record. Sticky actions respect safe areas, keyboard and large text. Long pages scroll above the action dock.

03 / FOUNDATIONS

# Components and interactive behavior

Components carry product meaning. A compact price card in a feed must preserve the same price type and pickup branch that appear on its detail screen.

![Primary payment button in ready, submitting and disabled states. The nearby consent control explains how to enable the disabled action.](../design/reference/ux-v1/bouton-paiement-etats.jpg)

| **Component**                | **Anatomy and rules**                                                                                                                                                                                                                                                                      |
|------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Opportunity card**         | Type label, exact product or variant, branch + zone, amount with descriptor, availability and relevant time. Private offers label “Offre privée”. Campaigns show “Prix provisoire”, accepted maximum and upfront amount. A buying plan shows the desired price and interested-buyer count. |
| **Amount summary**           | Ordered rows for principal, fees and total. Emphasize one amount for the current decision. Right-align whole francs. Use nonbreaking groups in “15 000 F CFA” and repeat currency on payment CTAs and receipts.                                                                            |
| **Branch and zone selector** | Location icon, text and current scope. The sheet lists city, selected zones, search, empty results and Apply. Mark temporary additions “Pour cette recherche”. Cancel discards sheet edits.                                                                                                |
| **Tier progress**            | Keep every threshold and its price visible on the campaign detail. Mark the current tier with text and a distinct marker. Show confirmed count/capacity, the minimum for success and how many more buyers unlock the next price. Unpaid holds only affect available places.                |
| **Status panel**             | Icon, concise state, consequence, timestamp/reference where relevant, and permitted action. Pending, failed, returned, closed and sold out each have distinct text. Keep consequential states in the record.                                                                               |
| **Action dock**              | One explicit action with verb and object or amount. Show why an action is blocked next to the unmet condition. Disable on submission and recover the original command after interruption.                                                                                                  |
| **Selection and consent**    | Mark selection with label, border and check. Default financial consent unchecked. Checking consent applies it to the displayed quote. The separate pay action initiates authorization. A change to accepted terms clears consent.                                                          |
| **Product media**            | Use actual branch product photos. Keep a stable 4:3 gallery, variant-specific media, aspect-safe crop and tap-to-zoom. Show defects at a usable scale. A missing photo gives a labeled fallback, while required seller uploads block publication.                                          |

Forms retain input after failure and show inline field errors plus an error summary for long pages. Announce the first invalid field and move focus there on submit. Use a sheet for reversible single-task edits. Confirm cancellation of a funded commitment on a separate review step that lists the seat, amount and refund effect.

While submitting a payment, keep the same button width and reference and announce its busy state. When consent is missing, place the reason beside the unchecked control. Use transient feedback for favorites and copied references. Payment success, changes to a pickup deadline or a refund result require a persistent destination. Reduced-motion mode uses an immediate state update. A provisional price animation must leave the end value and its label readable.

04 / FOUNDATIONS

# Sign in zones and search

B01–B05 carry guest selections into the registered account and make the distinction between a shopping zone and a pickup location clear.

## Onboarding sequence

| **Step**                 | **Design contract**                                                                                                                                                                                                                                            |
|--------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Welcome and identity** | Offer “Découvrir sans compte” and “Continuer avec mon numéro”. Label the international dialing prefix and show the masked destination on verification. Allow paste/autofill, edit number, retry after the server’s resend timer, and use a recovery/help link. |
| **Profile and city**     | Ask for the buyer’s name and an active city. Explain inactive localities and offer a return to browsing. Search tolerates accents. Keyboard Next and visible actions are equivalent.                                                                           |
| **Default zones**        | “Où fais-tu tes achats ?” Display active zones, selection count and “Enregistrer mes zones”. Require a selection for scoped activity. Keep temporary guest choices on registration. Interests are optional and skippable.                                      |
| **Search**               | Support text, photo and optional voice. Ask camera/microphone permission on use. Provide typing and existing photo alternatives. Let the user correct interpreted specs before any request is published.                                                       |

## Shopping zones and plan-specific pickup

Mes zones updates future browsing and new requests. “Ajouter des zones à cette recherche” changes only that request. A shared campaign outside the buyer’s usual area asks “Je peux retirer l’article à Gounghin” for this campaign only. In a Plan d’achat each member confirms their own pickup zones inside plan coverage. “Mes zones pour ce plan” edits that membership. Permanent preferences stay in Moi.

## Home composition

Start with “Bonjour Ben !”, Mes 3 zones and “Qu’est-ce que tu cherches ?”. Lead with “Les boutiques cherchent pour toi.” and the Trouve-moi ça action. Present Le Prix du Jour (“Compare les prix des boutiques.”) and Les bons plans (“Ensemble, payons moins.”). Below, display Les plans d’offre, Les plans d’achat and Le Prix du Jour in that order. Voir tout opens the corresponding plan tab. Comparer opens the daily catalog. Prioritize a genuinely actionable payment or pickup when needed.

Back from search restores query, filters and scroll. A guest who chose a closed public item before sign-in lands on its current closed state. Avoid sending that person to an unrelated Home screen.

05 / BUYER REFERENCE

# Home and current retail prices

Home introduces three shopping choices before showing local merchant plans, buyer plans and current prices. Both frames are views of the same scrollable Home in the same session. All examples are illustrative.

![Accueil at entry. Ben sees his three shopping zones, the individual request action and the two other feature entries. A merchant plan shows confirmed deposits and its next price.](../design/reference/ux-v1/B04-entree.png)

**B04 Accueil at entry**

Ben sees his three shopping zones, the individual request action and the two other feature entries. A merchant plan shows confirmed deposits and its next price.

![Accueil further down. Debby’s desired price and aggregate interest sit above daily retail quotes. “Voir tout” keeps the selected type. “Comparer” opens comparable packs.](../design/reference/ux-v1/B04-suite.png)

**B04 Accueil further down**

Debby’s desired price and aggregate interest sit above daily retail quotes. “Voir tout” keeps the selected type. “Comparer” opens comparable packs.

## Behavior under change

A pending debit or a pickup due today moves ahead of discovery on Home. On the comparison screen, a price that reaches 24 hours since confirmation drops out of the current range. If the last eligible price expires, show Demander le prix in the same context.

06 / BUYER FLOWS

# Requests and competing private offers

B06–B09 let a buyer describe what they want, decide who can respond and compare the responses on equivalent terms.

| **Screen**                  | **Information order and actions**                                                                                                                                                                                            |
|-----------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **B06 · Description**       | Product and category, quantity, condition, hard requirements, optional alternatives, total maximum budget, optional photo or voice. Explain “Ce budget reste privé”. Save draft on exit.                                     |
| **B07 · Zones and preview** | Show defaults separately from request-only additions. In the preview show exactly what branches will see and a separate “Visible uniquement par toi” block. Show expiry and “Publier ma recherche”.                          |
| **B08 · My requests**       | List active, reserved and past requests. Distinguish “2 offres” from a new match or a message. Detail exposes expiry, edit, expand zones, extend and close. An edit affecting requirements marks old offers “À reconfirmer”. |
| **B09 · Compare and reply** | Align variant/model, total for requested quantity, condition, charges, warranty, branch, availability and expiry. Buyer can change sort, open either offer, ask privately, decline or reserve.                               |

## Prevent misleading matches

Keep merchant responses separate from daily-price quotes and merchant offering plans. A campaign result shows maximum and upfront payment even when its provisional price sits below the buyer’s budget. Mark an accepted alternative “Alternative” and identify the changed specification. The buyer must explicitly accept higher maximum exposure. A low projected tier is insufficient for a standard budget match.

## Privacy and expiry

The seller view omits budget, personal phone and competing quotes. An attachment can still reveal text the buyer supplied, so provide a prepublish photo/description review. Threads name the branch and request. A new price or materially changed description gets its own revision, with “Vérifier la nouvelle offre” before reservation. Expired offers remain legible in history with action disabled and a route back to other offers.

Example: Ben requests one new 43-inch TV within 150 000 F CFA. At 125 000 F with six months’ warranty and 135 000 F with twelve, the two offers can be compared without guessing delivery location, quantity or condition. Selecting one opens its detail. Neither store sees the other price.

07 / BUYER REFERENCE

# Private budget and offer comparison

The buyer sees the budget on both screens. Merchant staff see the product requirements in their own lead view. They see neither the private maximum nor the other merchant’s offer.

![Request composer. An inline privacy note belongs next to the budget. The buyer can continue with text if the camera or microphone is unavailable.](../design/reference/ux-v1/B06-etape-1.png)

**B06 Request composer**

An inline privacy note belongs next to the budget. The buyer can continue with text if the camera or microphone is unavailable.

![Compare offers. Each offer opens independently. Show price and warranty in the same order so the buyer can compare the tradeoff.](../design/reference/ux-v1/B09-comparer.png)

**B09 Compare offers**

Each offer opens independently. Show price and warranty in the same order so the buyer can compare the tradeoff.

## Secondary states

Preserve the screen position when returning from a private conversation. If an offer expires during comparison, label its card immediately and prevent reservation. If the buyer revises the product, show the revision status before any earlier offer can be selected.

08 / BUYER FLOWS

# Price comparison and private inquiries

B10 starts with an exact product. B11 compares current, available branch prices. B12 handles the case where a buyer has a specific need but the comparison has no eligible quote.

## From catalog to branch

Select the pack and sale unit before requesting a comparison. For branded items show brand, size, pack count and unit. For loose commodities show type, grade and unit. “Riz parfumé · 25 kg” becomes comparable only after the brand or commodity definition is fixed. Show city and effective zones near the result count.

On B11 sort ascending by comparable total, with consistent tie handling. Include branch, zone, price, last confirmation and availability in each row. An exact single result shows its amount and “1 boutique”. Where reservable stock exists, offer “Réserver”. Otherwise “Voir la boutique” opens hours, address and contact options. Keep collective prices in a separate labeled block beneath ordinary retail.

| **State**                  | **UI and next action**                                                                                                                                              |
|----------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **No comparable product**  | Preserve search text. Offer a more precise variant choice or Trouve-moi ça.                                                                                         |
| **No current quote**       | “Aucun prix récent dans tes zones.” Show Demander le prix first, then explicit area expansion.                                                                      |
| **Inquiry submitted**      | “Demande envoyée aux boutiques concernées.” Let buyer follow the request from Recherches. Repeated taps reuse the active inquiry.                                   |
| **Private answer**         | “Réponse privée de \[boutique\]”. Show recipient, exact pack, amount and time. Only an explicitly confirmed generally available retail price enters the comparison. |
| **Offline cached results** | Show last sync and possible expiry. Disable reservation and inquiry submission until verification returns. Refetch on reconnect.                                    |

An alert is a persistent price watch. Saving a product is a bookmark. Neither creates a request, reserves inventory or counts toward a campaign. If a conditional campaign tier alone could meet an alert, use “Prix possible si le palier est atteint”.

08 / BUYER FLOWS / CONTINUED

# Compare a retail price and collect a reservation

A fresh daily quote can lead to an ordinary reservation when that branch offers collection. A reservation opened from a private quote uses the same pickup flow.

![Daily price comparison. The shopper compares the same pack across branches and sees when each price was confirmed.](../design/reference/ux-v1/B11-plusieurs-prix.png)

**B11 Daily price comparison**

The shopper compares the same pack across branches and sees when each price was confirmed.

![Ordinary pickup. The buyer checks the balance and branch before showing the pickup code.](../design/reference/ux-v1/B23-pret-a-retirer.png)

**B23 Ordinary pickup**

The buyer checks the balance and branch before showing the pickup code.

09 / BUYER FLOWS

# Creating and joining a buying plan

On the Bons plans tab, the heading reads “Les bons plans” and the subtitle reads “Plus on est nombreux, moins on paie.” Show Plans d’offre and Plans d’achat as two tabs, with Créer un plan d’achat and Mes plans reachable from either view.

## Create and join

| **Action**          | **Design contract**                                                                                                                                                                                                                                                                           |
|---------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **B32 · Create**    | Ask for product, hard specs or variant, desired unit price, city and plan zones. Preview the public price and creator display name. Say “Les boutiques pourront proposer leurs conditions.” End with “Publier le plan d’achat”.                                                               |
| **B33 · Join**      | Show “Plan lancé par Debby”, “47 acheteurs intéressés”, “Prix souhaité · 110 000 F” and “3 propositions de boutiques”. Place “Aucun paiement pour rejoindre ce plan” beside “Rejoindre le plan”. Open “Mes zones pour ce plan”. Confirm one or more plan zones before showing “Plan rejoint”. |
| **B34 · Compare**   | Show merchant, branch, product/condition, maximum, provisional price, upfront payment and deadline for each proposal. Show other plan zones separately. A member may inspect a proposal there, then explicitly add its zone to this plan before funded checkout in B17.                       |
| **B35 · Mes plans** | Give separate views for Créés, Rejoints and Participations payées. Rejoints opens “Mes zones pour ce plan”. Paid rows open the order, receipt or payment status.                                                                                                                              |

## Empty, changed and closed states

Before a proposal exists, say “Aucune proposition de boutique pour le moment” and let members share or leave. A closed plan states whether previously published merchant offers are still open. Leaving a buying plan stops interest updates. It does not cancel a paid merchant commitment. Use its separate terms and cancellation flow for that.

## At the counter

B22–B24 retain ordinary reservation review, branch, balance, deadline, buyer-only code and single-use cashier handover. Private offers and eligible daily retail quotes remain reservable. Deposit-backed orders show final price less deposit. Prepaid orders can show zero at pickup alongside a pending refund.

10 / BUYER REFERENCE

# Discover both types of plan

The two views share one navigation tab. The count on an offering plan measures confirmed payments. The count on a buying plan measures people who have expressed interest.

![Les plans d’offre. The fan, rice and solar kit show provisional prices, targets and confirmed payment counts. Each opens its own merchant plan.](../design/reference/ux-v1/B15-plans-d-offre.png)

**B15 Les plans d’offre**

The fan, rice and solar kit show provisional prices, targets and confirmed payment counts. Each opens its own merchant plan.

![Les plans d’achat. The TV plan shows Debby, aggregate interest, desired price and active merchant proposals. Joining is free.](../design/reference/ux-v1/B15-plans-d-achat.png)

**B15 Les plans d’achat**

The TV plan shows Debby, aggregate interest, desired price and active merchant proposals. Joining is free.

## Discovery scope

Use existing zone preferences and identify the pickup branch on merchant plans. Mes plans stays accessible when the buyer changes discovery zones. Keep the create action available when either discovery list is empty.

10 / BUYER REFERENCE / CONTINUED

# From interest to a concrete offer

Debby’s TV plan has 47 interested shoppers. Each merchant sets the terms of its own response. Buyers decide individually whether a proposal is worth accepting.

![Buyer plan detail. Rejoindre le plan opens pickup-zone selection. Saving adds one interested buyer and enables matches in their accepted zones.](../design/reference/ux-v1/B33-detail.png)

**B33 Buyer plan detail**

Rejoindre le plan opens pickup-zone selection. Saving adds one interested buyer and enables matches in their accepted zones.

![Merchant proposals. Each row links to an independently funded Plan d’offre. A 110 000 F desired price remains visible even when a proposal’s maximum is higher.](../design/reference/ux-v1/B34-propositions.png)

**B34 Merchant proposals**

Each row links to an independently funded Plan d’offre. A 110 000 F desired price remains visible even when a proposal’s maximum is higher.

## Retry and privacy

Preserve membership after a failed checkout and preserve an existing paid receipt after a member leaves. Public previews show aggregate interest and the creator’s display name. Omit the membership roster and individual private request budgets.

10 / BUYER REFERENCE / CONTINUED

# Create and manage a plan

Before publishing, the creator can review the product, desired price and zones. After publication, buyers can return to Mes plans at any stage.

![Publish a buying plan. Debby sees which specifications, price and zones she will publish. She can return to edit before confirming.](../design/reference/ux-v1/B32-publier.png)

**B32 Publish a buying plan**

Debby sees which specifications, price and zones she will publish. She can return to edit before confirming.

![Mes plans. The buyer can switch between created plans, interest memberships and confirmed commitments. Show the order or receipt when a financial record exists.](../design/reference/ux-v1/B35-mes-plans.png)

**B35 Mes plans**

The buyer can switch between created plans, interest memberships and confirmed commitments. Show the order or receipt when a financial record exists.

## Notifications

“Une boutique a proposé un plan d’offre” opens the proposals list. Only a verified eligible payment can trigger “Ta participation est confirmée”. A buyer may leave or mute interest alerts without losing access to paid records.

10 / BUYER REFERENCE / CONTINUED

# Respond from Espace Pro

A merchant can start an independent Plan d’offre or use the same commercial action to respond to existing buyer demand.

![Merchant dashboard. The active branch has three commercial actions. Existing pickup and support work stays accessible.](../design/reference/ux-v1/M04-tableau-de-bord.png)

**M04 Merchant dashboard**

The active branch has three commercial actions. Existing pickup and support work stays accessible.

![Respond to a buying plan. The selected branch reviews interest in its pickup zone and opens the stock, tier and payment editor. The next page shows the full zone breakdown for Ben’s plan.](../design/reference/ux-v1/M23-repondre.png)

**M23 Respond to a buying plan**

The selected branch reviews interest in its pickup zone and opens the stock, tier and payment editor. The next page shows the full zone breakdown for Ben’s plan.

10 / BUYER REFERENCE / CONTINUED

# Pickup zones on Ben’s buying plan

In this example, Ben creates a separate TV plan and adds Ouaga 2000 alongside his three usual zones. Debby selects Gounghin and Pissy. Each checked row means willingness to collect from a merchant there.

![Choose pickup zones. Confirm at least one plan zone. If no default zone overlaps, ask the buyer to choose a zone or leave. Screen readers announce each zone and checkbox state.](../design/reference/ux-v1/B33-zones-du-plan.png)

**B33 Choose pickup zones**

Confirm at least one plan zone. If no default zone overlaps, ask the buyer to choose a zone or leave. Screen readers announce each zone and checkbox state.

![Read demand for this branch. Show “Zones acceptées par les participants”. Of 47 unique buyers, 38 accept Gounghin, 32 Pissy, 26 Patte d’Oie and 19 Ouaga 2000. Zone counts overlap.](../design/reference/ux-v1/M23-demande-par-zone.png)

**M23 Read demand for this branch**

Show “Zones acceptées par les participants”. Of 47 unique buyers, 38 accept Gounghin, 32 Pissy, 26 Patte d’Oie and 19 Ouaga 2000. Zone counts overlap.

## When a proposal is outside Debby’s choices

Mark it “Hors de tes zones pour ce plan”. On the proposal, offer “Ajouter Ouaga 2000 à ce plan ?” with “Ajouter cette zone” and “Garder mes zones”. Confirming changes 19 to 20 and leaves the total at 47. Return to the same proposal. Payment requires a separate review and authorization.

10 / BUYER REFERENCE / CONTINUED

# Add a pickup zone from a proposal

Debby opens an offer for Ben’s TV plan. Boutique Issa’s provisional price of 105 000 F is within the 110 000 F target. Its maximum price, deposit and pickup location stay visible while she considers the extra trip.

![Inspect a proposal outside accepted zones. Opening this offer leaves Debby’s membership and the merchant’s counts unchanged. She can back out or open the zone confirmation.](../design/reference/ux-v1/B34-hors-de-tes-zones.png)

**B34 Inspect a proposal outside accepted zones**

Opening this offer leaves Debby’s membership and the merchant’s counts unchanged. She can back out or open the zone confirmation.

![Confirm one plan-specific change. “Ajouter cette zone” saves Ouaga 2000 and returns to the same proposal. “Garder mes zones” returns with the original two zones.](../design/reference/ux-v1/B34-ajouter-une-zone.png)

**B34 Confirm one plan-specific change**

“Ajouter cette zone” saves Ouaga 2000 and returns to the same proposal. “Garder mes zones” returns with the original two zones.

## Continue to the offer

After a successful save, announce “Ouaga 2000 ajoutée à ce plan”. Enable the usual offering-plan action. The buyer can review the price and authorize mobile money separately. If saving fails, keep the two confirmed zones and show a retry for the same edit.

11 / PAID CAMPAIGNS

# Campaign detail and checkout

The Plan d’offre follows “10.3 The campaign experience” in the V1 build specification. A shopper sees the product, the live price and what additional confirmed buyers could unlock. Both independent merchant plans and responses to a Plan d’achat use B16 and the same B17 payment review. The detail example shows 17 buyers earlier in the day and Home shows 24 later. Live entries refresh from the same count.

## B16 detail hierarchy

Lead with the merchant’s product photo, name, branch, zone and condition. Give “Prix collectif provisoire” the largest number, with “Maximum” and “Objectif” beside it. Put all four buyer-count/price pairs on the page. At 17 buyers, mark the 10-buyer tier “Actuel” and show “17/30 paiements confirmés” directly below. Follow with the exact count to the next price, closing time and minimum for success. At narrow widths or large text, stack the tiers in reading order.

| **Confirmed buyers in the fan example** | **What a buyer sees**                                                                                                        |
|-----------------------------------------|------------------------------------------------------------------------------------------------------------------------------|
| **0–9 of 30**                           | Opening maximum 15 000 F CFA. Minimum is 10. At closing below minimum, the campaign fails and upfront principal is returned. |
| **10–19**                               | Provisional 13 500 F. At 17, show “Encore 3 pour atteindre 12 000 F”.                                                        |
| **20–29**                               | Provisional 12 000 F. At 29 there is one more confirmed buyer to reach the lowest tier.                                      |
| **30**                                  | Provisional 10 000 F until close. A temporarily full campaign stops new starts. A canceled seat can reopen before cutoff.    |

## Participation and payment

On B16 show the merchant’s payment model, “À payer maintenant”, “Solde estimé au retrait” and “Écart avec le prix maximum”. At the illustrated tier that gap is 15 000 − 13 500 = 1 500 F. It remains provisional until closing. “Je participe · 3 000 F” opens B17. “Partager pour payer moins” opens the system share sheet with a public campaign link.

B17 shows the payment method, fees, maximum price, actual upfront amount, estimated and maximum pickup balances, branch and deadline. For a buying-plan member, confirm any added pickup zone before B17. A direct shared offer outside usual zones asks for offer-specific pickup acceptance. Consent begins unchecked. Retrieve a fresh quote and ask for consent again if the terms change.

“Payer 3 000 F CFA” opens B18 for partner authorization. Disable repeat submission and resume the original attempt on return. Count a participant only after the server verifies both the mobile-money payment and an eligible campaign place.

12 / BUYER REFERENCE

# Campaign price and payment consent

Section 10.3’s fan campaign has 17 confirmed buyers. Three more would bring the provisional price from 13 500 F to 12 000 F. The left screen invites the buyer to join or share. The right screen reviews a 3 000 F deposit before authorization.

![Price and tier progress. The product photo, four tiers and number of buyers still needed appear together. The primary button opens payment review. Sharing opens the public campaign link.](../design/reference/ux-v1/B16-paliers-acompte.png)

**B16 Price and tier progress**

The product photo, four tiers and number of buyers still needed appear together. The primary button opens payment review. Sharing opens the public campaign link.

![Deposit review. The buyer can distinguish the estimated 10 500 F pickup balance from the maximum 12 000 F balance. The reference shows consent after selection.](../design/reference/ux-v1/B17-acompte-consentement-accepte.png)

**B17 Deposit review**

The buyer can distinguish the estimated 10 500 F pickup balance from the maximum 12 000 F balance. The reference shows consent after selection.

## Reading the figures

The deposit is credited toward the final price. At the current tier, 13 500 − 3 000 leaves an estimated 10 500 F to pay at pickup. If cancellations move the campaign back up before close, the accepted maximum leaves at most 12 000 F to pay at pickup.

12 / BUYER REFERENCE / CONTINUED

# After payment and full prepayment

Both screens use the same campaign layout. On the left the buyer already holds a confirmed place in the deposit edition. On the right the merchant selected full prepayment for a separate edition.

![After a confirmed deposit. “Acompte déjà payé” records the 3 000 F received. Sharing becomes the main action. Gérer ma participation opens the receipt, terms and cancellation option before cutoff.](../design/reference/ux-v1/B20-acompte-confirme.png)

**B20 After a confirmed deposit**

“Acompte déjà payé” records the 3 000 F received. Sharing becomes the main action. Gérer ma participation opens the receipt, terms and cancellation option before cutoff.

![Full-prepayment edition. “Je participe · 15 000 F” opens review for the maximum product price. Pickup balance is zero. The illustrated 1 500 F difference is a possible return at the current tier.](../design/reference/ux-v1/B16-paiement-integral.png)

**B16 Full-prepayment edition**

“Je participe · 15 000 F” opens review for the maximum product price. Pickup balance is zero. The illustrated 1 500 F difference is a possible return at the current tier.

## Live campaign and prototype controls

Use the server-confirmed buyer count and the merchant’s fixed payment model in the live UI. Live counts come from verified payments. The merchant sets the payment model before publication. At capacity show the current price as provisional through close. Once closing begins, replace join/share-to-lower actions with campaign status and then the final result.

13 / PAID CAMPAIGNS

# Payment recovery close and refunds

Represent the debit, seat, final price, pickup and refund separately. One verified debit can lack an eligible seat. One completed pickup can still have an outstanding refund.

| **Server state**                           | **Headline or explanation**                                                                                                                             | **Available action**                                                                    |
|--------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------|
| **Authorization interrupted / unknown**    | “Paiement en vérification”. Keep original amount and reference. Explain that leaving the screen is safe.                                                | Vérifier le statut · Obtenir de l’aide. Suppress repeat payment while unresolved.       |
| **Definitively failed with no debit**      | “Le paiement a échoué. Ta participation n’est pas confirmée.”                                                                                           | Voir le motif when available. Offer fresh checkout after refreshing quote and capacity. |
| **Verified, eligible and active**          | “Ton acompte est confirmé. Tu participes !” Use full-payment copy for a prepaid edition.                                                                | Open B20. See progress, share the campaign or manage cancellation before cutoff.        |
| **Debit verified without a place**         | “Paiement reçu, aucune place disponible.” Display the full return obligation and tracking reference.                                                    | Suivre le remboursement. No confirmed-participant badge.                                |
| **Closing and checking final payments**    | “Vérification des derniers paiements”. Freeze new joins. Mark the current price provisional until finalization.                                         | Open the existing participation and terms.                                              |
| **Success / below minimum**                | Success shows signed-off unit price, balance and any return. Failure shows “Minimum non atteint”, amount to be returned and support.                    | Open pickup if eligible, or follow the refund.                                          |
| **Refund requested / confirmed / overdue** | “Remboursement en cours”, “Remboursement confirmé” or “Remboursement à vérifier”. Show expected date when supplied and confirmed amount when evidenced. | Show receipt, original reference, case and next update.                                 |

Before cancellation, summarize the upfront payment, expected full principal return, fee treatment and loss of place. Confirm with “Annuler ma participation”. Re-open shows the resulting state even if the network dropped. A no-show routes to the disclosed policy and help. A merchant unable to supply after a partial return triggers a case for the outstanding principal. Other buyers’ locked final prices stay intact.

14 / BUYER REFERENCE

# A pending debit and a finalized price

These screens illustrate two separate transactions. The left buyer initiated a deposit. The right buyer participated in a full-prepayment campaign for the same product.

![Payment status unknown. The reference and next safe action survive closing the app. Waiting for partner evidence never triggers a second payment prompt.](../design/reference/ux-v1/B19-paiement-en-verification.png)

**B19 Payment status unknown**

The reference and next safe action survive closing the app. Waiting for partner evidence never triggers a second payment prompt.

![Final price and refund. A 15 000 F prepayment and a final price of 10 000 F leave zero at pickup and a 5 000 F refund in progress.](../design/reference/ux-v1/B21-prix-final-remboursement-en-cours.png)

**B21 Final price and refund**

A 15 000 F prepayment and a final price of 10 000 F leave zero at pickup and a 5 000 F refund in progress.

## Change only the proven state

When the provider confirms the 5 000 F return, update the refund wording and record the receipt. Leave the final price and zero pickup balance as shown. If the buyer collects while the refund is pending, keep refund tracking reachable from Mes paiements.

15 / BUYER SERVICES

# Personal records sharing and support

Use Moi as the stable entry for reservations, payments, savings, settings and help. A payment reference must still be findable after Home changes or the campaign closes.

| **Destination**                             | **Design contract**                                                                                                                                                                                                      |
|---------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **B22 and B24 · Reservations and receipts** | Separate À retirer from history. The receipt itemizes the product, variant, branch, paid online, paid at the counter, outstanding amounts and handover date. Enable a purchase-linked review after confirmed collection. |
| **B25 · Mes alertes**                       | Show product/criteria, condition, target, expiry and zones. Allow edit, pause, renew and delete. Conditional tier hits display the maximum exposure and a clearly conditional price.                                     |
| **B26 · Favoris**                           | Allow immediate save/undo and show the item’s current state on return. Expired content retains an explanation and can be removed.                                                                                        |
| **B27 · Mes économies**                     | Show completed purchase and evidenced comparison. Expose the reference, equivalent variant, actual buyer cost including fees and date. Exclude unsupported savings. Returning excess prepayment is a separate refund.    |
| **B28 · Mes paiements**                     | Filter paid, pending and refunded. Each row names the payment type, amount, branch, date and state. Detail explains original debit, partial returns, outstanding amount and help reference.                              |
| **B29–B30 · Settings and support**          | Update zones, notification preferences, privacy options and account details. Deletion explains access loss and retention for open obligations. Reporting from an order carries its reference, evidence and case history. |
| **B31 · Public merchant profile**           | Show branch address, hours, verified scope, categories, active opportunities and reviews linked to completed purchases. A toggle between branches refreshes prices, stock and pickup rules.                              |

Push notifications use the object’s state and user permission. An alert can say “Une boutique a répondu à ta recherche”. A refund notification says “Ton remboursement a été confirmé” only on verified return. Keep private budgets, codes and phone numbers off lock screens. Opening any notification refreshes the object with current permissions.

16 / MERCHANT EXPERIENCE

# Branch work and commercial tools

Espace Pro speaks to the merchant with vous. Keep the selected branch visible on a dashboard, in every composer, and immediately above an action that changes inventory or fulfills an order.

## First use and dashboard

M01–M03 request business identity, categories, address, operating hours, branch photos and verification documents when required. Separate ordinary merchant approval from paid-campaign eligibility. Explain the next missing item, who reviews it and how to add it. An operator with different branch roles sees the tasks permitted in the current branch.

M04 prioritizes upcoming pickups, operational exceptions and unhandled requests. Its three main commercial actions are “Répondre aux recherches”, “Créer un plan d’offre” and “Confirmer mes prix du jour”. A shop can open the same offering editor from a compatible buyer plan, with the origin and branch already identified.

| **Workflow**                            | **Screen behavior and recovery**                                                                                                                                                                                                                                                        |
|-----------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **M05–M06 · Leads and offers**          | Filter by current branch and category. Show requested quantity, hard specs and expiry. Compose from actual stock, add photos, total and charges, condition, warranty and validity. Preview the buyer view. Preserve draft when the request changes and request reconfirmation.          |
| **M07–M09 · Catalog and daily prices**  | Search exact pack, propose missing variant, edit price and availability, select rows and confirm. Return a per-row outcome. When replying to Demander le prix default to “Répondre à ce client”. Explicit “Publier aussi comme prix en boutique” starts a separate public confirmation. |
| **M23, M11–M12 · Respond and allocate** | From a buyer plan, inspect the desired product and how many unique members accept pickup in the selected branch’s zone. Choose an eligible branch and enter M13 to publish an inventory-backed proposal. Recheck available stock. Show paid, held and free units separately.            |
| **M20–M22 · Business management**       | Preview public storefront, edit hours, manage branch grants, expiry and paid plan. Explain entitlement changes before confirmation. Existing receipts, orders and support remain accessible after downgrade.                                                                            |

Changing branch with an unsaved draft prompts “Garder le brouillon pour Pissy ?” Restore the target branch’s own draft. Never submit data for the previously selected branch after switching.

17 / MERCHANT EXPERIENCE

# Campaign editor and counter handover

Design the campaign form around what the shop can physically supply and what every participant will accept financially. Autosave each step and show a human-readable edition summary before publishing.

| **Step**                                   | **Required content and validation**                                                                                                                                                                                             |
|--------------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **M13.1 · Product and stock**              | Exact product and condition, actual photos, branch, allocatable stock, unit per buyer, capacity and minimum. If capacity exceeds available stock, name the branch and free quantity.                                            |
| **M13.2 · Tiers and upfront model**        | Editable threshold/price rows. Thresholds rise and prices fall. The deposit is positive and cannot exceed the lowest possible price. Full prepayment collects the maximum.                                                      |
| **M13.3 · Terms and preview**              | Opening, close, cutoff, pickup window, fees, refund rules and verified beneficiary. Show a preview with buyer amounts and a signed-off edition. Protect accepted terms while checkouts are underway.                            |
| **M14–M16 · Live, result and fulfillment** | A merchant sees confirmed, held and available separately. Example: 30 allocated, 24 confirmed, 3 held and 3 available. At close show “Vérification en cours”, then final result, affected orders, pickup list and refund queue. |
| **M17 · Handover**                         | Select branch order, check product and amount, enter buyer-presented code and acknowledge counter payment if applicable. Final submit is “Confirmer la remise”. The code is redeemed once.                                      |
| **M18–M19 · Finance and cases**            | Separate provider receipts, payouts due, completed payouts, refund exceptions and disputed sums. Link evidence and case owner. Give the merchant an appeal path.                                                                |

## Counter failures

Wrong branch, wrong code, expired code or repeated redemption must not display an unrelated buyer’s information. A previously completed handover returns the recorded receipt to authorized staff. During an outage show “Remise non confirmée. Vérifiez la vente avant de recommencer.” Preserve local input only as appropriate and refresh the order before enabling a new submission.

Keep the already paid amount and sum to collect side by side in the cashier work view. Fully prepaid orders show 0 F to collect, even when the partner still owes a price-difference refund. Staff must not collect the 5 000 F return as a new balance.

18 / MERCHANT REFERENCE

# At the shop counter

The daily-price reference depicts two explicitly selected rows after the merchant has reviewed stock. The pickup reference depicts a cashier who has already entered the buyer-presented code and acknowledged receiving the cash.

![Confirm two daily prices. Choice of branch and number of selected rows are visible. A partial failure should leave the failed row available for correction.](../design/reference/ux-v1/M08-confirmer-mes-prix.png)

**M08 Confirm two daily prices**

Choice of branch and number of selected rows are visible. A partial failure should leave the failed row available for correction.

![Complete one handover. The cashier sees the amount to collect, amount already paid and the effect of completing the handover. The acknowledgment starts unchecked.](../design/reference/ux-v1/M17-retrait-acquittement.png)

**M17 Complete one handover**

The cashier sees the amount to collect, amount already paid and the effect of completing the handover. The acknowledgment starts unchecked.

## Implementation detail

The authoritative order may change after the cashier opens this screen. Recheck status and balance on submit. On success, replace the action with the receipt, timestamp and staff/branch identity. Payment receipt and physical handover remain distinct records.

19 / OPERATIONS

# Founder Studio queues and casework

Founder Studio should answer a specific operational question in one record. For a missing refund, an operator needs the original debit, price difference, existing refund instruction, current provider evidence and customer contact history.

## Desktop layout

At desktop width show a left navigation rail, queue filters and sortable rows. An open case uses a record column and a narrower evidence/actions panel. Keyboard focus follows the same order. On narrow viewports replace the split pane with a record page, then stack evidence beneath the primary facts. Preserve queue filters on Back.

| **Queue**                       | **Information and controlled action**                                                                                                                                     |
|---------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Markets and catalog**         | Review active locality, zone, branches, product equivalence and stale supply. Preview affected records before merging a variant or deactivating a zone.                   |
| **Verification and moderation** | Show submitted evidence, status, allowed capabilities and exact reason for review. A seller can receive a correction request and reply. Preserve history of restrictions. |
| **Campaigns and stock**         | Inspect edition, pool, confirmed/held counts, frozen roster, locked price and pickup exceptions. Suspending new joins keeps obligations visible.                          |
| **Payments and refunds**        | Search masked buyer or transaction reference. Show amounts, evidence timeline, same-instruction lookup, reconciliation result and next update date.                       |
| **Settlements and disputes**    | Show conditional funds, eligible proceeds, disputed amount and any held payout. Record evidence, reason and approval required for exceptions.                             |

## Consequential actions

Before a restriction, financial adjustment or targeted announcement, the review screen lists who is affected, the outcome, effective time and the operator’s reason. Require the assigned permission and any approval named in the financial policy. Studio cannot change a finalized campaign price. Keep the record read-only after closure, with a separately authorized adjustment workflow.

Queue empty states differentiate “Aucun dossier à traiter” from “Aucun résultat pour ces filtres”. Show last successful data refresh. On stale financial data or unknown provider status offer verification against the existing instruction. Return to the same case after completing that lookup.

20 / OPERATIONS REFERENCE

# Refund investigation in Studio

The operator is investigating a 5 000 F refund. The left side explains the amount. The right side identifies the existing instruction that the operator can verify.

![Refund case at desktop width. The status and history stay visible beside the next permitted action. The reference uses synthetic case RF-1028.](../design/reference/ux-v1/S10-remboursement-bureau.png)

S10 Refund case at desktop width

The status and history stay visible beside the next permitted action. The reference uses synthetic case RF-1028.

## Evidence and permissions

Read the current partner status and preserve the event timestamp. A successful lookup changes “Retour confirmé” only when backed by partner evidence. If the partner remains unreachable, retain the existing instruction, show the assigned owner and next escalation. Support staff can read the permitted case facts. Finance roles receive the controls appropriate to their grants.

## Layout at smaller widths

Stack Montants → Historique → Instruction existante. Put the case reference in the persistent page header. Keep the action reachable by keyboard and ensure its result is announced. The narrow layout must not hide why the 5 000 F is due or which instruction was checked.

21 / PUBLIC WEB

# Opening a shared opportunity

WhatsApp messages, merchant QR codes and public links open one canonical page. The recipient can judge the location, current price and status before installing or signing in.

![A campaign opened from a link. Use the same product, four price tiers and confirmed count as B16. The public page shows the cost of joining and hands off to the same campaign in the app.](../design/reference/ux-v1/W01-campagne.png)

**W01 A campaign opened from a link**

Use the same product, four price tiers and confirmed count as B16. The public page shows the cost of joining and hands off to the same campaign in the app.

**Use the B16 campaign layout for public links and QR codes. Show the product and branch, all tiers, “Maximum” and “Objectif”, the next drop, amounts, fees and deadline. “Continuer dans Mon Bro” opens the current campaign. Keep the destination through sign-in and require explicit acceptance of an out-of-zone pickup.**

A shared buying plan shows product, creator display name, desired price, zone, interested-buyer count and eligible proposals. Joining after sign-in asks for accepted pickup zones. Opening a shared proposal grants no geographic consent. A storefront shows one branch, hours, address and live purchasing opportunities.

If app handoff fails, keep the page usable, provide the appropriate store link and a way to reopen the same shared link. A static WhatsApp card carries a snapshot timestamp. The landing page refreshes live availability and price. Sharing, opening or saving creates no paid place or stock hold.

22 / INCLUSIVE DESIGN

# Accessibility low data and recovery

Accessibility acceptance covers visual contrast, reading order, touch, language and what a person can do when the network recovers. The web target is WCAG 2.2 AA. Test equivalent buyer and merchant tasks on VoiceOver and TalkBack.

## Verified token combinations

| **Pair**                         | **Contrast ratio** | **Design use**                                                   |
|----------------------------------|--------------------|------------------------------------------------------------------|
| **White on primary forest**      | 9.00:1             | Primary actions and positive white-on-green summaries.           |
| **Ink on sunshine / pale coral** | 10.26:1 / 11.63:1  | Offering-plan highlights and buying-plan labels. Pair with text. |
| **Secondary text on cream**      | 6.21:1             | Metadata, branch details and freshness.                          |
| **Control edge on surface**      | 3.91:1             | Input boundary. Use ink for the actual field value.              |
| **Critical red on cream**        | 6.86:1             | Inline error with label and correction.                          |

## Inputs, focus and speech

Use at least 48 × 48 logical units for native touch targets and equivalent spacing on touch web. Each segmented input accepts paste as one logical value. Preserve focus after validation and restore it to the control that opened a sheet. Web dialogs trap keyboard focus while open, close with Escape when safe and expose an accessible title. Avoid announcing live price ticks on every update. Announce a material state change politely, and read money as an amount plus “francs CFA”.

At 200% text scaling, stack label/value pairs and wrap buttons. Keep numbers with units and prevent clipped branch names. Provide accessible names such as “Choisir taille M, un article disponible” and “Prix provisoire, treize mille cinq cents francs CFA”. Reduced motion uses immediate transitions. The status label, icon and available action must still make sense in grayscale.

## Network and data

During initial load use a noninteractive skeleton matching the eventual list. If cached data exists, keep it readable during refresh. A filtered empty list offers “Effacer les filtres”, while an access-denied view offers “Revenir” or role-appropriate help. Lead with text and small thumbnails. Fetch full photos on demand. Show when a cached result was last refreshed. Preserve drafts, filters and the original payment reference after process restart. Require server refresh for current stock, monetary actions and code redemption. On permission denial retain a text entry route. For failures expose the safe next action, an existing reference and a path to support.

Reference for web acceptance: World Wide Web Consortium, Web Content Accessibility Guidelines 2.2. [W3C recommendation](https://www.w3.org/TR/WCAG22/)

23 / INTERACTION STATES

# French copy and status rules

Buyer-facing copy uses tu. Merchant-facing copy uses vous or a neutral action label. Use plain terms the buyer can repeat at the counter. Copy that describes fees, dates or financial eligibility must use the accepted edition and partner facts.

| **Trigger**                            | **Primary copy**                                                             | **Follow-up or action**                                                               |
|----------------------------------------|------------------------------------------------------------------------------|---------------------------------------------------------------------------------------|
| **No prices / no local supply**        | “Aucun prix récent dans tes zones.” / “Aucune offre récente dans tes zones.” | “Demander le prix” / “Élargir la recherche”. Explain when the expansion is temporary. |
| **Out-of-area pickup**                 | “Retrait à Gounghin, en dehors de tes zones.”                                | “Je peux retirer l’article à Gounghin.” Show branch address before acceptance.        |
| **Stock conflict on confirm**          | “La taille M vient d’être réservée.”                                         | “Voir les tailles disponibles”. Keep old choice visible.                              |
| **Revised merchant offer**             | “La boutique a modifié son offre.”                                           | “Comparer les changements”. Highlight the changed amount, condition or expiry.        |
| **Pending mobile-money result**        | “Ton paiement est en cours de vérification. Ne paie pas une deuxième fois.”  | “Vérifier le statut”. Present help and original reference.                            |
| **All places temporarily held**        | “Toutes les places sont prises pour le moment.”                              | Show confirmed count and closing time. Recheck availability before offering to pay.   |
| **Campaign canceled by buyer**         | “Ta participation est annulée.”                                              | When money is owed, show “Remboursement en cours” and exact amount.                   |
| **Final deposit-backed purchase**      | “Prix final · 10 000 F CFA” and “À payer au retrait · 7 000 F CFA”.          | “Voir mon retrait”. Show 3 000 F CFA already paid on the same receipt.                |
| **Full prepayment difference**         | “5 000 F CFA à rembourser” → “5 000 F CFA remboursés”.                       | Use the second phrase only after the provider confirms the actual return.             |
| **Refund overdue or provider unknown** | “Ton remboursement doit être vérifié.”                                       | “Suivre mon dossier”. Show promised date if known and the next support update.        |
| **Checkout or pickup offline**         | “Connexion nécessaire pour vérifier ce paiement.” / “Remise non confirmée.”  | Recover the transaction before enabling a new money or stock operation.               |
| **Bulk reconfirmation partly failed**  | “2 prix confirmés. 1 prix reste à vérifier.”                                 | “Revoir le prix”. Preserve successful rows and identify the failed one.               |

Dates use local branch time and an explicit day and hour before commitment. Examples use “4 décembre à 18 h”. When a current quote was confirmed on the same day, “Aujourd’hui à 09:05” is acceptable. Also expose the full timestamp in detail and to assistive technology.

24 / HANDOFF INDEX

# Buyer screens B01 to B15

Each ID names a screen family. Add a state suffix in design files, such as B11 / Aucun prix or B33 / Plan rejoint. Preserve the base ID in engineering tickets and usability findings.

| **ID and screen**                  | **Entry → next**                                                                | **Variants to hand off**                                               |
|------------------------------------|---------------------------------------------------------------------------------|------------------------------------------------------------------------|
| **B01 · Welcome**                  | Launch → guest discovery or B02.                                                | New guest, returning guest, preserved link.                            |
| **B02 · Sign in**                  | Protected action → phone, code, recovery → B03 or origin.                       | Invalid code, resend timer, lost number, interrupted verification.     |
| **B03 · Preferences**              | Verified account → name, city, zones, optional interests → destination.         | Guest selections restored, inactive locality, no zone chosen.          |
| **B04 · Accueil**                  | Buyer tab → search, creation, local opportunity or outstanding action.          | Pending debit, pickup due, sparse market, stale data.                  |
| **B05 · Global search**            | Search box → query/text/photo/voice → results or B06.                           | Correct extraction, media denied, empty result, offline draft.         |
| **B06 · Request**                  | Trouve-moi ça → structured need, specs, total budget → B07.                     | Saved draft, quantity change, invalid amount, media upload retry.      |
| **B07 · Coverage and publish**     | B06 → selected zones + merchant preview → B08.                                  | Defaults, one-off additions, duplicate submit, published confirmation. |
| **B08 · Recherches**               | Tab → active/history/alerts → request or B09.                                   | No replies, new reply, paused/reserved, closed, expired, reopen.       |
| **B09 · Offer compare and thread** | B08 → comparison, branch offer and private reply → reservation.                 | Alternatives, stale revision, expired offer, unanswered thread.        |
| **B10 · Daily catalog**            | Home → exact everyday product and pack → B11.                                   | Brand ambiguity, unsupported pack, no matching product.                |
| **B11 · Comparison**               | B10 → fresh branch rows → branch, alert, reserve or B12.                        | One quote, several, none current, offline cache.                       |
| **B12 · Inquiry**                  | No price → send inquiry → private or generally available reply.                 | Submitted, duplicate, reply restricted, published retail quote.        |
| **B15 · Bons plans**               | Buyer tab → Plans d’offre / Plans d’achat; Créer un plan d’achat and Mes plans. | Empty zones, either plan type, closed object, restored filters.        |

25 / HANDOFF INDEX

# Buyer screens B16 to B35

A buyer can always reopen a purchase or unresolved payment from Moi, including when a campaign is absent from current discovery.

| **ID and screen**                | **Entry → next**                                                                         | **Variants to hand off**                                                             |
|----------------------------------|------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------|
| **B16 · Campaign detail**        | Feed or W01 → product photo, inline price tiers, join or share → B17 for payment review. | Below minimum, next tier, full due to holds, closed, canceled.                       |
| **B17 · Checkout review**        | B16 → networks, terms, consent → B18.                                                    | Deposit, full prepayment, fees, out-of-zone pickup, changed quote, ineligible buyer. |
| **B18 · Provider authorization** | B17 → external authorization → B19.                                                      | Leaving app, user returns, timeout, provider unavailable.                            |
| **B19 · Payment status**         | Redirect, notification or Moi → recover attempt → B20 or refund.                         | Pending, verified/with seat, failed, debit without seat.                             |
| **B20 · My participation**       | Confirmed → live tiers and amount paid → share or manage participation → B21.            | Before/after cutoff, cancellation pending, closing verification.                     |
| **B21 · Campaign outcome**       | Closing notification or history → result → B23/B28.                                      | Successful deposit/prepaid, minimum missed, merchant canceled, refund owed.          |
| **B22 · Reservations**           | Private offer, reservable retail quote or Moi → review, confirm, history → B23.          | Ordinary total, hold expiry, price changed, canceled, out of stock.                  |
| **B23 · Pickup**                 | B22/B21 → amount, instructions, code → B24.                                              | Ready, expired, already redeemed, zero balance, disputed.                            |
| **B24 · Receipt and review**     | Handover → receipt, rating, evidence → support if needed.                                | Counter payment, prepaid, partial return, already reviewed.                          |
| **B25 · Alerts**                 | Recherches → create/edit/monitor → matched item.                                         | Target hit, conditional tier, paused, expired, deleted.                              |
| **B26 · Favorites**              | Moi → saved opportunities → live or ended detail.                                        | Saved/removed, expired, unavailable branch.                                          |
| **B27 · Savings**                | Moi → documented total → purchase/baseline.                                              | No evidence, completed purchase, amended or refunded.                                |
| **B28 · Payments**               | Moi → deposits, balances, refund lines → receipt/case.                                   | Pending, partial return, confirmed, reversed or overdue.                             |
| **B29 · Profile and settings**   | Moi → profile, zones, notification settings, privacy → saved defaults.                   | Unsaved changes, deletion impact, recovery required.                                 |
| **B30 · Support**                | Purchase, payment or Moi → case creation → timeline.                                     | Attach evidence, upload retry, assigned, resolved, appeal.                           |
| **B31 · Storefront**             | Branch link → address, hours, active items, reviews → detail.                            | Alternate branch, closed today, inactive or restricted.                              |
| **B32 · Plan creation**          | Bons plans → draft → publish.                                                            | Private preview, invalid desired price, zone snapshot, offline draft.                |
| **B33 · Buying plan**            | Home, shared link or Mes plans → join/leave.                                             | Accepted zones, no overlap, interested, owned, closed.                               |
| **B34 · Proposals**              | Buying plan → compare → B16.                                                             | Other plan zones, explicit expansion, stale edition, no stock.                       |
| **B35 · Mes plans**              | Bons plans → Créés / Rejoints / Participations payées.                                   | Membership and receipt separate, empty filter, ended plan.                           |

26 / HANDOFF INDEX

# Merchant screens M01 to M23

The active business, branch and staff permissions determine available actions. Every mutation needs a visible pending, success and retry/recovery outcome.

| **ID and screen**                  | **Entry, action and critical state**                                                                                             |
|------------------------------------|----------------------------------------------------------------------------------------------------------------------------------|
| **M01 · Registration**             | From Moi, open Espace Pro. Capture business and first branch. Save incomplete application.                                       |
| **M02 · Verification**             | Review evidence, resubmit requested items and distinguish general from financial eligibility.                                    |
| **M03 · Mode and branch**          | Switch account context or branch. Resolve unsaved drafts and update active role.                                                 |
| **M04 · Dashboard**                | Show branch work and the three official commercial actions. Respect branch staff permissions.                                    |
| **M05 · Demandes**                 | Filter routed leads and open request details. Handle stale, expired or already answered leads.                                   |
| **M06 · Private offer**            | Compose, preview, edit and reply. Show accepted revision, decline and reconfirmation.                                            |
| **M07 · Catalog**                  | Search exact reference, assign branch items and propose a missing product. Track review.                                         |
| **M08 · Price checklist**          | Select, update and confirm prices. Treat unavailable variants and per-row conflicts separately.                                  |
| **M09 · Inquiry response**         | Reply to named recipient. Publishing a public price requires separate express confirmation.                                      |
| **M11 · Inventory**                | Count branch stock, review allocation history and report discrepancies. Block over-allocation.                                   |
| **M12 · Reservations**             | List held/reserved/expired units, release or open pickup. Scope every record to its branch.                                      |
| **M13 · Campaign editor**          | Enter product, stock, tiers, model, terms and preview. Show invalid thresholds and publish outcome.                              |
| **M14 · Campaign progress**        | Show confirmed, held and available places. Display full and reopened states.                                                     |
| **M15 · Campaign close**           | Show verification, immutable success/failure result, obligations and exception cases.                                            |
| **M16 · Fulfillment board**        | Filter ready/collected/disputed orders. Preserve sale and refund as separate states.                                             |
| **M17 · Pickup**                   | Validate code and balance, confirm once, return receipt or recover after timeout.                                                |
| **M18 · Finances**                 | Separate partner funds, refundable amounts, conditional proceeds and settled payouts.                                            |
| **M19 · Support and appeals**      | Open a case against the order or restriction, upload evidence and review outcome.                                                |
| **M20 · Storefront and branches**  | Edit profile, hours, address and branch details. Preview public display.                                                         |
| **M21 · Staff**                    | Invite, scope, revoke and show effective capabilities for each branch.                                                           |
| **M22 · Pro**                      | Show entitlements, effective date, billing status and downgrade effects. Preserve active obligations.                            |
| **M23 · Respond to a buying plan** | See unique buyers and overlapping zone counts. Select a branch, create a linked Plan d’offre through M13 and track the response. |

27 / HANDOFF INDEX

# Studio and public screens

Studio entry uses authenticated operator access and public pages use public object identifiers. A private receipt or pickup code never becomes a public page.

| **ID and screen**                  | **Primary task and essential state**                                                                                                                    |
|------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------|
| **S01 · Overview and geography**   | Activate/deactivate localities or features after previewing affected branches and opportunities.                                                        |
| **S02 · Catalog**                  | Review missing variants, packaging and duplicate suggestions. Preserve historical references on merge.                                                  |
| **S03 · Merchant verification**    | Examine evidence, approve, request changes or restrict a stated capability.                                                                             |
| **S04 · Buyer support**            | Find an account with masked identifiers, record access reason and handle recovery/deletion requests.                                                    |
| **S05 · Content moderation**       | Review individual requests, buyer-authored plans, eligibility of proposals and retail freshness. Log the decision and its effect on each active object. |
| **S06 · Campaign and stock**       | View configured edition, pool, cutoff roster and locked price. Escalate deficits or fulfillment failures.                                               |
| **S07 · Dispute cases**            | Assign, request evidence, hold disputed settlement, resolve and expose appeal status.                                                                   |
| **S08 · Announcements**            | Preview audience, locality, message and timing. Confirm the intended recipients before dispatch.                                                        |
| **S09 · Payment lookup**           | Search an original or provider reference and distinguish debit status, seat and amount.                                                                 |
| **S10 · Refund exceptions**        | Inspect existing instruction and evidence, verify status and route an overdue case.                                                                     |
| **S11 · Settlement**               | Review eligible proceeds, fee/hold lines, recipient verification and permitted approvals.                                                               |
| **S12 · Reconciliation**           | Inspect unmatched amounts, attach statement evidence and resolve with an auditable adjustment.                                                          |
| **S13 · Business and analytics**   | Read subscription states, supply coverage, conversion and measurement definitions.                                                                      |
| **S14 · Permissions and controls** | Manage access and feature flags. Show impact, reason, audit trail and rollback path.                                                                    |
| **W01 · Public campaign**          | Read the live price ladder, next drop and pickup terms. Sharing opens the public link. Continue in the app for checkout.                                |
| **W03 · Public storefront**        | View branch details, current opportunities and verified reviews. Handle restricted or closed branch.                                                    |
| **W04 · Public buying plan**       | Show public desired price, interested count, creator, zone and proposals. Sign in to join without payment.                                              |

28 / RELEASE REVIEW

# Prototype acceptance and field testing

Run these scenarios through normal entry points using a buyer, branch staff member and operator. Use synthetic identities and seeded product data. The prototype validates comprehension. Production evidence is required for actual funds movement and stock allocation.

| **Scenario**                          | **Pass condition**                                                                                                                                                                           |
|---------------------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **01 · Guest follows a shared link**  | Recipient sees the same live tier ladder, can name pickup branch and upfront amount, and returns to the same campaign after sign-in. Sharing alone changes neither count nor zones.          |
| **02 · Private television budget**    | Buyer identifies the private amount. Seller sees eligible requirements and their own thread. Competitor cannot open the private offer.                                                       |
| **03 · Price becomes stale**          | At exactly 24 hours the stale quote leaves the range. With none left, buyer can request the price without changing product or zones.                                                         |
| **04 · Buying plan to offering plan** | Join Debby’s group with no charge or hold. Compare three proposals, choose one, authorize mobile money. Only the chosen proposal gains one eligible confirmed purchase.                      |
| **05 · Deposit comprehension**        | At 17/30 the shopper finds the 20-buyer tier at 12 000 F without another tap, then distinguishes 3 000 F now, 13 500 F provisional, 10 500 F estimated later and 12 000 F maximum later.     |
| **06 · App closes after payment**     | Reopen original attempt. Pending status contains reference, safe exit and help. No second debit action is offered while unresolved.                                                          |
| **07 · Full before cutoff**           | Held seats and confirmed count are distinguishable. At a cancellation, the provisional tier may change. Only a final result says “Prix final”.                                               |
| **08 · Full prepayment and refund**   | Shopper distinguishes 0 F at pickup and 5 000 F owed back. After provider confirmation, refund receipt updates without changing final price.                                                 |
| **09 · Cashier and handover**         | Correct branch and amount visible. Wrong code/branch cannot complete pickup. Repeat submit returns the same completed handover.                                                              |
| **10 · Refund investigation**         | Operator traces original debit, final price and instruction. Status lookup cannot accidentally create another financial instruction.                                                         |
| **11 · Accessible recovery**          | Complete checkout review and recovery using only assistive technology. At 200% text, all amounts, consent and actions remain accessible.                                                     |
| **12 · Low-data continuity**          | With slow data, browse text before large photos. With no connection, preserve draft and show the last sync. Reconnect and refresh before committing.                                         |
| **13 · Branch pickup demand**         | Debby selects Pissy and Gounghin on Ben’s TV plan. The Ouaga 2000 merchant sees 19 of 47. Dismiss keeps 19. Explicit acceptance yields 20 of 47. Verify the buyer’s defaults and paid count. |

Suggested first field pass: five shoppers and three merchants across two pilot zones. Ask users to explain the money aloud before tapping and to locate a closed reservation without prompting. Record confusing words, wrong amounts, hesitation and recovery steps. Any repeated confusion about the maximum, pickup balance, refund or a second debit requires revision and retest before paid rollout.

29 / RELEASE REVIEW

# Design files and release decisions

Use stable screen IDs and version the French copy alongside the example data.

## Design handoff

| **Deliverable inside the design file** | **Completion check**                                                                                                                                                                  |
|----------------------------------------|---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Foundations and components**         | Provide semantic tokens, typography, 4-unit spacing, responsive margins, control variants, focus, error, loading and disabled semantics. Document typography fallbacks.               |
| **Frame naming**                       | Use “B17 / Acompte / Consentement accepté” or “M17 / Retrait / Déjà remis”. Mark device width, role, active branch, payment model and relevant state as properties.                   |
| **Layout and prototype**               | Build mobile flows at 390 logical units, test at 320 and 360, and verify large text. Test Studio at compact and 1280+ desktop widths. Link entry, Back, recovery and terminal states. |
| **Copy and data**                      | Bind amounts, time, branch, expiry, fee treatment and provider status to structured state. Supply realistic long labels, zero amounts, single-result and sparse-zone fixtures.        |
| **Content on detail pages**            | Deliver normal, missing and loading asset variants. Use real merchant imagery for product or defect claims. Describe size, pack and condition in text.                                |
| **Review evidence**                    | Record accessibility results, role visibility screenshots with test data, and outcomes of the thirteen scenarios. Resolve blocking findings before broad rollout.                     |

## Proposed design decisions

Use the supplied Mon Bro artwork and tokens. The 390-unit layout, component dimensions and pilot sample provide starting points for validation. The three feature names, buyer and merchant navigation, private budget, zone scope, 24-hour price expiry, required funded participation and immutable final price follow the marketplace build.

Use approved partner terms for supported networks, eligibility, fees, refund deadlines, no-show policies and settlement messaging. The examples use fictional branches and zero fees. Replace sample dates, transaction references and copy that depends on the contract before releasing live checkout.

## References

The product photograph illustrates the fan example. Live Plans d’offre use merchant-supplied photos. [Pro Breeze product reference](https://probreeze.com/products/16-inch-pedestal-fan-low-energy-dc-motor-black)

Companion build specification V1. See §§7–8 for buyer plans and pickup zones, §10.3 for the campaign experience, §29 for plan APIs and §§36–38 for acceptance tests.

