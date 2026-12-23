# Mon Bro — Founder Studio redesign specification

**Version:** 1.0 · 22 December 2026  
**Audience:** Founder, product designer, frontend and backend engineers, QA, and operations  
**Status:** Proposed design and implementation handoff; ready for design and engineering review.  
**Product language:** French in Studio; this specification is in English with French interface copy.

## 1. Purpose and authority

Founder Studio is the internal web application used to operate Mon Bro. This redesign addresses the founder's feedback that Studio is overly designed and confusing. It replaces the current interface structure and visual presentation while retaining the existing marketplace's operating capabilities, permissions and safeguards.

A first-time operator should be able to answer: **What needs my attention? What is this record? What can I safely do next?** A solo founder should be able to complete routine work without navigating a dashboard of competing metrics and notices.

**Source and precedence:** This specification is a UI/UX and implementation addendum. It draws on the current Mon Bro marketplace build and UI/UX specifications, the December 10 catalog and AI addenda, and Studio handoffs through Handoff 4 Part 8, including the attached Part 8 brief. It does not replace their financial, privacy, geographic, product and operational rules. Later founder decisions take precedence where older documents conflict, including the clarified Trouve-moi ça flow: show qualifying products in budget first; route a below-listed-price request only when the buyer explicitly chooses it. Strict product-based merchant eligibility applies. Do not infer that a product decision has been implemented in the repository.

**Design authority:** The information architecture and interaction rules here supersede earlier Studio *layouts and navigation*, not the underlying rights, availability, record state, audit or business behavior. Proposed copy for new layouts must be reconciled with existing canonical strings; legal notices and consequential-action text must retain approved meaning. If an old screen has an operation not listed explicitly here, preserve and map it during the inventory audit (§20); do not silently remove it. Public buyer and merchant interfaces are outside the redesign except where Studio links to their existing public view.

**Labels used below:** “Existing rule” indicates a rule reflected in the supplied sources. “Design decision” sets a proposed Studio solution. “Implementation proposal” is a concrete option to validate against the actual repository; route names, components, and API examples are not assertions about existing code. “Launch dependency” requires an explicit decision or external integration.

## 2. Outcomes and boundaries

### 2.1 Desired outcomes

1. One obvious starting point: a short, permission-aware list of work requiring action.
2. Five understandable work areas rather than several overlapping operational dashboards.
3. Familiar list → record → action navigation. Operators can find their way back with filters intact.
4. Everyday tasks take place on one record page; details, history and unusual controls are available without crowding the initial view.
5. Access, privacy, money movement, data integrity and customer trust remain protected.
6. Desktop is the primary operating environment; phone and 200% text scaling remain usable.
7. No added marketplace feature, extra infrastructure, AI quota, or new spending commitment is implied by this redesign.

### 2.2 In scope

- Workspace shell, sign-in handoff, role and environment indicators, queues, lists, records, forms and the complete shared state system.
- Catalog, shop and branch operations, support and account investigation, reports and moderation, finance, market operations, settings and existing monitoring.
- Permission-aware navigation, operational audit, low-connectivity behavior, responsive and accessible layouts.
- Screen-family and migration coverage; handoff and test requirements.

### 2.3 Outside scope

- A redesign of the buyer app, Espace Pro or public storefront; previews open the existing authorized public page.
- A new seller storefront business model, a new consumer marketplace feature, merchant referral commissions, paid promotional missions, or a free-data entitlement.
- Any new right to issue refunds, view personal data, change agreed campaign prices, or bypass a payment provider.
- Actual production deployment, new approvals or changes to the repository. The specification does not claim that these have happened.

## 3. Navigation and ownership

### 3.1 Primary navigation

| Destination | Operator's question | Contents |
|---|---|---|
| **À traiter** | What needs attention? | Permission-filtered work queues, assignments and exceptions; no separate task objects are required. |
| **Catalogue** | What products can branches register? | Merchant proposals, product families and variants, category attributes, shop types, approved images, imports and indexing. |
| **Boutiques** | Which shop or branch needs attention? | Verification, branch records, store permissions and eligibility, public information and merchant appeals. |
| **Assistance** | How do I resolve an issue or report? | Cases, guarded account access, reports about requests, plans, messages and reviews, plus appeals. |
| **Finances** | What happened to the money? | Transaction lookup, provider and statement status, refunds, holds, settlement, reconciliation and authorized exceptions. |
| **Réglages** | How is Mon Bro operated? | Localities and zones, team/access, feature controls, AI configuration and operations, notifications and permitted business settings. Place below the primary group, separated by a rule. |

Visibility is generated from server-granted capabilities. Do not display a queue, its count, record or a global-search suggestion to a person who may not access it. A valid record opened by deep link must still be authorized by the server; route access is not permission. Present active role and environment in the header; multiple roles combine according to server policy, never through client-side elevation.

### 3.2 Where previous areas move

| Earlier area or capability | New location | Rules |
|---|---|---|
| Marchés overview and work tiles | À traiter; geography in Réglages → Localités et zones | No loss of authorized queues or actual market metrics; deeper operational metrics move to their owning area. |
| Catalogue, proposals, images and schema | Catalogue | Existing published identities, history and branch selections remain intact. |
| Boutiques and verification | Boutiques | Cases concerning a branch can also be reached from Assistance; one canonical case. |
| Demandes et offres, campaigns and stock | Assistance → Activité du marché | Search and review reported/authorized activity in context; link to related branch, plan, reservation and finance records only where authorized. Read-only or exceptional controls follow existing permissions. |
| Litiges, accounts, reports and appeals | Assistance | Keep distinct case and moderation workflows, privacy boundaries and ownership. |
| Finances and provider incidents | Finances | Financial status is provider/ledger backed; support sees only authorized case context. |
| Paramètres, switches, notifications, AI, business controls | Réglages | High-impact settings have impact preview, audit and rollback where supported. |
| Public storefront W03 | Existing public site; linked from authorized branch page | Do not replace public design, content, privacy, or JavaScript-independent retry behavior. |

**Search scope:** Each area has its own contextual search. Do not introduce a universal customer search that bypasses account-access controls. “Activité du marché” is an operator lookup and review area, not a new buyer marketplace.

### 3.3 Page structure and routes

Implementation-proposed paths: `/studio/a-traiter`, `/studio/catalogue`, `/studio/boutiques`, `/studio/assistance`, `/studio/finances`, `/studio/reglages`. Nested routes identify the area and record, e.g. `/studio/assistance/dossiers/:caseId`. The implementation must map actual existing routes to canonical destinations using redirects that retain supported identifiers and query parameters; do not expose a private token or budget in URLs. Direct links open the record with a visible parent/back link. Return to a queue restores its search, filters, sort, page and scroll where safe. Browser back/forward and reload must work.

## 4. Design system and layout

### 4.1 Visual direction

Use the existing Mon Bro brand files and source-of-truth tokens, including the existing forest-green identity. Do not import Boutik+/Shop+ Modern Indigo into Mon Bro. Source Sans 3 remains the typeface where supplied. Start with a light canvas, restrained white surfaces, dark readable text, subtle separators and the existing green for selected navigation and primary actions. Do not invent replacement hex colors; resolve exact values from `design/reference/brand/` before build. New tokens, if necessary, must be named separately and reviewed against the brand tokens.

**Hierarchy:** page title → one-line explanation when needed → search/filter/action row → content → contextual actions. Prefer whitespace and simple rules to nested containers. Use badges only for operational state, not for decorative emphasis. Use one primary action per context; links and secondary buttons handle alternatives. Important warnings must remain explicit. Make decision effects and amounts scannable, even when that adds necessary text.

**Typography:** use the approved Source Sans 3 styles; tabular numerals for counts, money, dates and identifiers. Suggested starting scale, subject to token audit: 26/32 px page title, 20/28 section heading, 16/24 primary body, 14/20 secondary text, minimum 14 px for essential desktop content. Never encode state through color alone. Coral `#E05C48` is not body-size text.

**Writing:** use “vous” or neutral infinitive in Studio. Short, specific labels: “Examiner”, “Ajouter une note interne”, “Écrire à l’acheteur”, “Préparer la décision”. Explain what an action will do, who can see it and when it becomes final. Never describe pending as successful.

### 4.2 Desktop dimensions

At 1280 × 800: fixed sidebar approximately 224 px, header 64 px, content padding 32 px and content max width approximately 1440 px on larger displays. These are design starting values, not existing tokens. Lists use the available content width. A detail page has a flexible main column and an optional 320–360 px contextual action rail with a 24 px gap. The rail stays in normal reading order and may be sticky only if it never obscures content or keyboard focus. Do not show empty rails.

At the top of each page: breadcrumb or parent link, title and status; show an ID with copy button only where useful; use an explicit “Dernière actualisation” for server-driven queues and records. Keep controls accessible when text wraps.

### 4.3 Responsive layout

- **≥1024 px:** persistent sidebar; detail can use two columns where space permits.
- **768–1023 px:** compact navigation with labels retained, single-column detail unless both columns remain legible; no horizontal page scrolling.
- **<768 px:** header with “Menu” opening a modal navigation drawer; record first, actions after record; data tables turn into accessible stacked rows with their labels and record action. Filters open in an accessible panel. Do not hide essential columns or amounts.
- Validate **390 × 844**, **320 px width**, and **390 px at 200% text**. Vertical scrolling is acceptable. Do not truncate decisions, error explanations, IDs needed to act, or cash amounts. Minimum touch target **48 × 48 CSS px**. No fixed bottom bar may obscure a form, keyboard or status.

### 4.4 Shared components

| Component | Contract |
|---|---|
| Work list | Title, permitted queue count, oldest/last update when available, status and one “Ouvrir” or “Examiner” link per row. |
| Search/filter bar | Field label, explicit search semantics, filter values and “Effacer les filtres”; preserve selections after record navigation. |
| Status | Text label and optional icon; color is secondary. Show last verified time for live financial or availability states. |
| Record header | Human-readable title, status, reference, relevant branch/zone, parent link; show only authorized fields. |
| Description list | Field label paired with value; distinguish not provided, unavailable, expired and not applicable. |
| Action section | One main action; options and consequences visible before confirmation; one choice cannot masquerade as another. |
| Internal note | Label “Note interne · Jamais lue par l’acheteur”, author and time; visually and semantically separate from customer messages. |
| Customer message | Label “Visible par l’acheteur”; require explicit send; never send an internal note as a message. |
| Evidence link | Permission checked, purpose-specific, expiring access; show expiry and a safe missing/expired state; no public URL or open download in logs. |
| Decision review | Selected action, affected record, consequences, relevant amounts, customer-facing text and internal reason; confirm only if permitted and current. |
| History | Append-only event list, human-readable actor/time, authorization-scoped content, accurate system/partner attribution. |
| Feedback | Inline field errors; page-level status for saving, successful action, stale record, timeout and permission change; focus moves to relevant notice. |

## 5. À traiter — work hub

### 5.1 Default screen

Header: “À traiter” and “Les éléments qui demandent votre attention.” A “Dernière actualisation · [date et heure]” line and “Actualiser” control sit near the title. Below, a simple single-column queue list, grouped into “Boutiques et catalogue”, “Assistance” and “Finances” only when groups contain visible queues. A queue row contains its name, number of actionable items, optional oldest item age if safely available, and a single action. Links exist only when the operator is permitted to list that queue; avoid rendering hidden counts.

The original six queues remain accessible: “Boutiques à examiner”, “Catalogue à compléter”, “Dossiers à résoudre”, “Demandes signalées”, “Avis signalés” and “Messages signalés”. Add finance exceptions and plan reports only if the existing capability and permission exist. A queue with zero displays “Aucun dossier à traiter” in its row, without a misleading action. When every permitted queue is empty, show “Rien à traiter pour le moment.” plus the last refresh. When the operator lacks access to all queues, show “Aucune file disponible pour votre rôle.” When data fail, show “Impossible d’actualiser les files. Réessayez.” and the previous timestamp if cached.

No decorative chart, large KPI wall, invented priority score or false real-time claim. “Urgent” is shown only if an existing rule provides it; do not infer it solely from an old timestamp. If necessary, a finance or safety incident banner may appear once, with link and permission; it must not obscure core work.

### 5.2 Queue behavior

Counts and list rows derive from the same server-side definition and permission scope. Treat counts as informational snapshots, not locks. Opening a row rechecks its status. A work item may appear in a queue for multiple reasons; opening it always leads to the same record, avoiding duplicate cases. Assignment/claim is explicit where supported. Race: on opening a taken item, show the new owner; do not overwrite. Stale data have a visible timestamp. No automatic case assignment is introduced.

## 6. Catalogue

### 6.1 Landing and navigation

Default tab: “Propositions” for users who may process them; otherwise the first authorized tab. Tabs: **Propositions**, **Produits**, **Catégories et attributs**, **Types de boutique**, **Photothèque**, and **Imports et indexation**. Tabs disappear when the server denies access. “Produits” contains both families and saleable variants, with clear type labels; it is not a flat list of unrelated cards.

### 6.2 Merchant proposals

List columns: product description, submitting branch and zone, submission date, status, next action. Filters: status, category and search. Record header identifies the proposal and shop. Main column shows the submitted description, structured attributes, condition and reference photo if authorized, labeled “Photo fournie par la boutique · référence seulement”. Side rail: “Chercher un produit existant”, “Préparer un produit”, and a decision action appropriate to state.

Workflow: review → search duplicates → choose an exactly compatible published variant OR prepare family/variant draft → review → publish as authorized → return to proposal → review consent and select the correct variant → confirm decision. The photo supplied as evidence never automatically becomes an official catalog image. Show a distinction between “Variante préparée”, “Publiée” and “Proposition approuvée”; publishing alone does not approve the proposal or register it at a branch.

Where the original proposal includes explicit consent to add the approved exact product to that branch, apply the existing one-time conditions and eligibility checks. If there is no valid consent or the identity/condition differs, do not auto-register; instruct the branch to choose it in Mes produits. Prevent duplicate branch registrations on retry. Rejected or clarification outcomes retain reasons and supported notification behavior.

### 6.3 Product creation and edit

List fields: name, family/variant type, brand/model or generic description, category, publication status, last update; search includes stable IDs and approved aliases. Show “Ajouter un produit” only if permitted. A record shows category, normalized attributes, family relationship, exact/generic distinction, accepted conditions, image and publication status. Related versions and history are secondary sections.

Creation: category → family or variant → required attributes and identity → approved image → validation and possible duplicates → mobile card preview → review and publish. Keep an unfinished draft. A published item needs the existing required image policy, including an explicitly approved representative where allowed, and valid schema. Present missing fields beside the input. An exact item states brand/model when needed. An approved generic item is sufficiently specific for its category. A family alone is not an automatic wildcard for a branded exact model.

An identity-changing pack size, model or material attribute creates the appropriate new identity, not a silent overwrite. Archive disables new activity subject to existing contracts; historical orders, transaction snapshots and references remain. A merge is founder-authorized, previews affected records, retains stable historical references, and uses the actual supported migration semantics. Do not auto-merge based on AI or barcode alone.

### 6.4 Schema, images, bulk operations and indexing

- **Catégories et attributs:** create/edit category structure; define required/optional fields, units, enumerations and matching rules. Preview affected families, versions and merchant entry. Schema changes are versioned and validated before publication.
- **Types de boutique:** associate shop types with visible categories; preview what a merchant sees. This filters discovery only; explicit compatible product registration still governs opportunities.
- **Photothèque:** upload permitted assets, confirm rights and identity, review crop and assign an approved exact or clearly representative image. Missing/incorrect image is not masked by a store's reference photo.
- **Imports:** show file selection and template, parse/validate, dry-run with row-level errors and duplicate candidates, then explicitly commit. Stable external keys and idempotent retry prevent duplicate records. Show partial successes and allow corrected failed rows to be retried; do not claim atomicity unless the backend provides it.
- **Indexation:** show status/version, errors, timestamps and a supported retry to authorized operators. Normal exact lookup and product registration remain available when semantic indexing is pending. AI proposes candidates; the human confirms identity and compatibility. Do not claim embeddings or model quality have been validated.
- **Unmet searches:** aggregate only where the existing backend supports privacy-safe metrics; no raw buyer identity, private ceiling or private note is displayed.

## 7. Boutiques

### 7.1 List and branch identity

List/search by business or branch name, stable reference, city, zone and authorized status. Filters: “Toutes”, “À examiner”, “Informations demandées”, “Vérifiées”, and other statuses only if supported. Row shows branch name, legal/business name if different, zone, verification state and next permitted action. A merchant may have multiple branches; never conflate one branch's stock, address, roles, offers or verification with another's.

### 7.2 Review a shop

Open a branch record with “À examiner”, branch name, zone and last change. Main sections in order: “Informations de la boutique”, “Adresse et repère”, “Éléments à vérifier”, “Historique”. Verification evidence is purpose-scoped and time-limited; allow viewing only when the role and case permit it. Action rail: “Demander des informations”, “Approuver” or “Refuser” where actually available. Before a consequential choice show scope (business or this branch), effect, customer/merchant-facing notice, internal reason and appeal path where supported. Save an auditable result and show whether notification was queued, sent or failed, without pretending delivery was confirmed.

### 7.3 Branch detail

Tabs or sections: “Vue d’ensemble”, “Produits”, “Activité”, “Équipe”, “Historique”. Default overview shows address, verified state, operating hours, eligible activities, and public-page link if already available. Products show branch-selected variants and their registration/availability freshness; source stock, price and campaign details from their owning services. Activity links to relevant authorized records, not private cross-merchant offers. Team shows granted branch roles and effective access, not secrets. Suspension and reinstatement respect scope, existing obligations and operator rights. Never erase ongoing reservations or customer claims when visibility changes.

Empty, pending, denied, expired evidence, changed status and missing branch are handled under §15. “Boutique vérifiée” reflects the actual verified state and approved meaning; do not promise continuous stock verification.

## 8. Assistance

### 8.1 Landing and lists

Secondary navigation: **Dossiers**, **Signalements**, **Comptes**, **Activité du marché**. Each is independently permission-scoped. Dossiers list status, issue type, masked account reference, assignment, opened date and relevant hold. Filters include “Tous”, “À prendre en charge”, “Pris en charge”, “Recours en cours”, “Résolu”; types include “Problème au retrait”, “Problème après l’achat”, “Numéro perdu ou réattribué”, “Demande de suppression”, “Autre demande” when supported. Distinguish true empty “Aucun dossier à traiter” from “Aucun résultat pour ces filtres” and provide “Effacer les filtres”.

### 8.2 Support case detail

At 1280, main column: title and status → masked account reference → what happened and relevant transaction/branch snapshots → statement → authorized evidence → chronological history. Right rail: relevant next action, with only eligible controls. At 390 the rail follows the record and precedes history only if the same reading order is maintained for keyboard and assistive technology; otherwise place it after history consistently. Do not float or overlay evidence.

Use the supplied fixture to demonstrate the layout: case C2XL-9PDF, “Problème au retrait”, “Retrait suspendu”; Écranor 43EX1, Wend Électronique · Pissy, reservation W4RT-6MHC, 160 000 F CFA payable at pickup, 3 December 17 h, suspended pending review. Evidence is an expiring “Photo 1” link, not a decorative photo. These are example data, not real operational claims.

Actions are separate:
1. **Ajouter une note interne:** editor labeled “Jamais lue par l’acheteur”; explicitly save.
2. **Écrire à l’acheteur:** editor labeled “Visible par l’acheteur”; explicitly send; do not reuse text from internal notes.
3. **Résoudre le dossier:** eligible decision such as “Lever le blocage” or “Annuler la réservation”, with consequences, buyer-facing outcome and internal reason. Display only actions the backend authorizes for the current case and actor.

Support can work and annotate within assigned rights but cannot decide administrative outcomes unless specifically granted. Show “Seul un administrateur peut décider de ce dossier.” A case opened by the team and never visible to a buyer must not offer buyer messaging; resolution uses “Conclusion du dossier”. Resolved cases show decision, relevant amounts, customer-facing effect, reason, actor and time; subsequent notes follow existing rules. An appeal shows the submitted content, timestamp, authorized next decision and the current standing outcome; never imply a pending appeal has reversed it.

### 8.3 Accounts and deletion

Accounts are a restricted separate workflow, never an unrestricted search box. Search by approved partial phone/reference only with server-side rate limits and neutral results. Mask identifiers by default. Opening account context requires a legitimate case and explicit access reason; apply purpose, role, expiry, audit and self-access restrictions on the server. Do not return private budget, buyer private notes, pickup code or unrelated records to the client. Own account and own-account case access are refused with neutral explanation and alternative operator path. Expired access displays “Accès terminé” and requires a new case/reason. Search rate-limit state gives retry time without revealing whether an account exists.

Deletion request page: request status, reason, what is deleted and retained, disclosed retention deadline only when established, and permitted next action. If no retention deadline is established say “Échéance de conservation non établie.” If final deletion is not implemented/authorized, display “Finaliser la suppression” unavailable with the real reason; “Enregistrer la demande” may remain available if supported. Do not promise a deletion timeline or claim final erasure.

### 8.4 Reports and moderation

List “Signalements” by type: **Demandes**, **Plans**, **Avis**, **Messages**, with status and role-aware access. The record presents the reported object, report reason and date, previous decisions and decision section; never introduce unrelated personal data.

- **Messages:** Studio receives only the single reported message as it appeared when reported, not the conversation. Visually separate the quote from Studio UI; place the notice immediately beneath: “Le message tel qu’il était au moment du signalement. Le reste de la conversation n’est pas visible dans Studio.” Admin may keep or hide with reason. Hiding shows a placeholder without text to both sides, retains the record and resolves all open reports of that message under existing rules. Support can read but cannot decide.
- **Requests:** show the reported request, affected offers, conversation count, reservation count and reports only where authorized. Do not send the buyer's name, phone, private budget or account record to this page. Offer “Préparer le retrait” as the stronger decision and “Classer les signalements” as secondary; a final review makes the irreversible removal and its effects explicit. On removal say “Demande retirée”, not “suspendue”. If dismissed, “La demande reste telle quelle.” Never remove a closed or already decided request without a valid server transition.
- **Reviews:** show only the review and relevant report, with authorized decisions and reason. Merchants cannot remove reviews. If already decided, show the existing decision, actor and time. Support sees a read-only decision state.
- **Buyer-authored plans:** preserve the existing report queue, restricted object view, decision and appeal behavior; do not create a new enforcement right. Record the scope and preserve existing obligations and financial history.

### 8.5 Market activity and campaigns

Authorized lookup links requests, private offers in their permitted scope, daily-price review, buying plans, offering plans, inventory and reservations. Results display record type, status, branch or zone and last update. Separate operational facts from moderation reports. Campaign detail must expose applicable counts, capacity, cutoff, current state, frozen close snapshot and exceptions; distinguish confirmed payment, pending and interest. Never edit immutable tiers after participation starts or change the final close price. A financially committed plan participant is distinct from a non-paying expression of interest. Zone counts reflect participant-accepted zones and are not additive unique people; show merchants the count applicable to their branch's zone. Operations cannot invent a compensating action absent an authorized backend/provider path.

## 9. Finances

### 9.1 Landing and lookup

Secondary navigation: **Transactions**, **Remboursements**, **Rapprochement**, **Versements**, **Exceptions**. Show each only when authorized and supported. The landing page starts with a search by transaction, purchase, provider or branch reference and a compact exception list, not a dashboard full of money totals. Show incident age, last verified event and next responsible actor when known. Counts never expose money records to unauthorized users.

### 9.2 Transaction detail

Show operation reference; linked purchase/plan and branch; buyer identifier only to the extent allowed; amounts with distinct labels; local status, provider status and each timestamp; ledger/statement linkage; relevant refund or hold; event history; authorized next action. Label separately “Instruction envoyée”, “Confirmation du partenaire reçue”, “Remboursement confirmé” and “Statut inconnu”. A provider redirect or client timeout alone cannot create confirmed participation or a completed refund. Never expose card/OTP secrets, pickup code, raw provider payloads or restricted beneficiary details.

### 9.3 Refund, reconciliation, settlement

Refund record: amount owed, already confirmed refunded, remaining balance as calculated by the authoritative service, provider refund ID, evidence and latest verification, promised time only if contractually established, and next follow-up. An uncertain prior refund must be resolved before another instruction; never issue a second refund solely because the first response timed out. Reconciliation displays statement import, unmatched items, references, discrepancy, last attempt and authorized next action. Settlement shows eligibility and unresolved holds; disputed amounts remain held according to the financial contract. Immutable finalized prices and historical snapshots are read-only.

Finance may investigate and propose adjustments only within granted rights. Exceptional manual release needs independent authorized approval under the existing operating model. If a solo-founder pilot cannot provide it, disable that exceptional release and escalate to an authorized partner; routine rule-based refunds remain possible. Do not invent a beneficiary change or provider settlement flow. Partner financial integration, fee treatment, real timing and compliance remain launch dependencies.

## 10. Réglages and operations

### 10.1 Localités et zones

List localities, zones, state, affected branches and applicable features. Show changes as proposals with explicit scope and preview. Archiving a zone cannot rewrite historic transaction location snapshots or silently cancel pickup. Affected ongoing arrangements follow existing migration/support procedures. The UI should name the actual effective time and support rollback only if implemented.

### 10.2 Équipe et accès

Display named account, assigned roles, scope, status and last applicable activity if permitted. Roles are gender-neutral. Distinguish existing administration, support and finance capabilities from any proposed finer-grained permissions; do not fabricate rights. Grant, revoke and scope controls must be server-authorized, audited and protected with the existing step-up/MFA rules. No user can grant themselves a permission merely through the UI.

### 10.3 Fonctions et notifications

List existing feature controls by locality, branch, network and environment as applicable. Show current state, effect, previous change and time. The review includes who is affected, effective moment and recovery path. Freeze of new financial activity must not remove lookup, dispute, refund or pickup access. Template editors preserve approved notices and are versioned. No new sponsored-data policy is created.

### 10.4 IA et opérations

Display only implemented administrative settings: allowed feature-specific mode, model/provider version, service health, cost or budget measures if available, and processing/indexing status. Show timestamps, owner and environment; no raw sensitive prompts, voice, private budgets or secrets. Controls cannot permit automatic cross-feature guidance, autonomous payment or catalog publication. Shopping AI is invoked within the user's selected feature; backend validates allowed actions and retrieval scope. Provider choices in the AI addendum require current technical verification and testing; this redesign does not assert costs, quality or rollout readiness.

## 11. Permissions and privacy

This table describes minimum boundaries, not a replacement for the authoritative capability matrix. “Admin” means an operator actually granted the relevant administration permission; ownership alone does not bypass backend checks. Support and finance may have multiple separately granted permissions.

| Action | Support | Finance | Authorized admin | Required protection |
|---|---|---|---|---|
| Open permitted case, add internal note | If granted | If granted | If granted | Case scope, audit; notes remain internal. |
| Send buyer case message | If granted and case is buyer-visible | If granted | If granted | Explicit send, permitted recipient, audit. |
| Decide moderation/support outcome | Read-only unless explicitly granted | Read-only unless explicitly granted | Only if specific decision capability granted | Reason, scope, current version, logged result. |
| Search/open account | Only if case access granted | Only if case access granted | Only if case access granted | Masked by default; reason, limited duration, no self-access. |
| View/reconcile payment | Only authorized limited case context | If granted | If granted | Provider/ledger evidence, purpose and scope. |
| Exceptional manual money release | No | Propose if granted | Only within approved split authority | Independent approver/partner; otherwise disabled. |
| Publish catalog/change policy | If explicitly granted | If explicitly granted | If specifically granted | Version, validation, impact review, audit. |

Enforce all of this in API authorization and data projections, not just hidden controls. Hide out-of-scope fields from responses. A report page cannot fetch the full conversation or the buyer's private budget simply because an administrator opens it. Do not export sensitive data by default. Logs and analytics exclude names, phone numbers, budgets, message bodies, media URLs, OTPs and pickup codes. Signed evidence access is short-lived; revoke or expire according to actual storage capabilities. Audit views must be access-controlled too.

## 12. Five representative screen blueprints

These are design-ready examples using the existing Mon Bro brand, not final pixel renders. Fixtures are illustrative.

### FS-01 · À traiter

- **Header:** “À traiter”; subtitle “Les éléments qui demandent votre attention.”; last refresh and “Actualiser”.
- **Main:** plain grouped rows: “Boutiques à examiner · 1 · Examiner”, “Catalogue à compléter · 2 · Examiner”, “Dossiers à résoudre · 3 · Ouvrir”, then “Demandes signalées · 4”, “Avis signalés · 1”, “Messages signalés · 2”. Counts are fixtures.
- **Behavior:** click a row to open the existing queue with all records. Permission filtering precedes counts. Empty queues use the correct neutral empty copy. No six large decorative cards.
- **Mobile:** same order in stacked rows; menu opens drawer; numbers and actions remain legible at 320 px.

### FS-02 · Catalogue / Proposition

- **Header:** “Proposition de produit”; proposal reference and status, branch and zone; back to proposals.
- **Main:** submitted product name, normalized fields, condition, original description; a clearly labeled merchant reference image or missing-image state; candidate matches and warnings only when returned by the server.
- **Actions:** “Chercher un produit existant”, “Préparer un produit”, then explicit proposal review and confirmation when eligible. Consent and one-time branch-registration consequences appear before confirmation.
- **Mobile:** data then actions; no image masquerades as an approved catalog image. Unsent decisions survive a recoverable network error.

### FS-03 · Boutiques / Boutique

- **Header:** “Maison Awa · Gounghin”; business “Awa Commerce”; current verification status; back to Boutiques.
- **Main:** address and landmark, opening times, allowed activities, a concise product/branch summary and relevant cases. “Voir la page publique” opens the already existing page.
- **Actions:** role- and state-appropriate “Examiner la boutique” or secondary actions. Evidence access and suspension are explicit, not hidden behind a decorative menu.
- **Mobile:** overview followed by actions, then related sections; horizontal scrolling is not needed.

### FS-04 · Assistance / Dossier

- **Header:** “Problème au retrait”, C2XL-9PDF, “Pris en charge”, “Retrait suspendu”.
- **Main:** masked account, reservation and branch, statement and evidence, then ordered history. Distinguish “Note interne · Jamais lue par l’acheteur” from “Message · Visible par l’acheteur”.
- **Action rail:** “Ajouter une note interne”, “Écrire à l’acheteur”, “Résoudre le dossier”. Editors open only on selection. Resolve requires review of effect and reason. Support receives a read-only administrative-decision explanation.
- **Failure behavior:** record changed → retain draft, reload and review; unknown response → retain identical operation and safely retry (§15).

### FS-05 · Assistance / Message signalé

- **Header:** “Examiner un message signalé”, message reference, status and link back to queue.
- **Main:** a single reported message in a quotation-style block with author role and timestamp; the privacy notice immediately follows. A second section contains the report reason, reporter role and date.
- **Decision:** “Conserver le message” or “Masquer le message”; show what each means for both participants; require reason and confirmation. No rest-of-conversation access. Support sees a decision restriction. Already-decided state replaces the form with recorded result.
- **Mobile:** message → notice → report → decision; no content lost.

## 13. Complete screen-family and state inventory

The goal is exhaustive *coverage by pattern and ownership*, not a claim that this table enumerates every state in the repository. During delivery, enumerate every exact `INVENTORY.md` state and every current route, map each to one row below and track the required applicable states; an unmapped record blocks sign-off. Preserve deep links, fixture semantics, exact required copy and preexisting capabilities. If a function is absent or an entitlement is unknown, mark it as unavailable or unresolved; do not invent a working control.

| ID | Screen family | Core views / tasks | Required additional states |
|---|---|---|---|
| FS-00 | Entry and shell | Sign-in transition, role/environment, navigation, session expiry | unauthenticated, denied, expired, changed role, mobile drawer |
| FS-01 | À traiter | permitted work hub and queue links | all zero, no permission, loading, partial error, stale, offline |
| FS-02 | Queue/list pattern | search, filters, sort, paging, open record | true empty, no results, loading, error, changed, unauthorized |
| FS-03 | Catalog proposals | list, detail, exact match, create draft, review and decide | missing evidence, no match, already decided, consent absent, invalid/archived match, stale, timeout |
| FS-04 | Catalog products | families, exact/generic variants, create, edit, validate, publish, archive, merge | draft, validation, duplicate, preview, published, archived, conflict, failed index |
| FS-05 | Schema/types/images | category and attribute versions, shop type mapping, asset rights, previews | missing image, invalid schema, image access expired, denied, failed save |
| FS-06 | Catalog imports/indexing | select, dry run, row errors, commit, results, index status/retry | partial completion, duplicate retry, queued, failure, unavailable |
| FS-07 | Shops/branches | list, record, verification, evidence, decision, appeal, team, public link | missing, denied, declined, changed, suspended, already decided, notification failure |
| FS-08 | Support cases | queue, detail, assignment, note, buyer message, resolution, appeal | internal-only, resolved, changed, timeout, denied, missing after action, offline |
| FS-09 | Accounts | masked search, case/reason, restricted view, lost number, deletion request | empty neutral, rate limited, self-access blocked, access expired, retention unknown, unavailable deletion |
| FS-10 | Reports | list/detail/decision for request, plan, message, review | read-only role, already decided, stale preview, changed, unknown response, final, nothing to decide |
| FS-11 | Market activity | requests/offers, prices, buying/offer plans, campaigns, stock, reservation lookup | no result, restricted view, closed/final, stale snapshots, unavailable service |
| FS-12 | Finance | transaction, refunds, holds, reconciliation, payouts, exceptions | unknown provider state, unmatched statement, pending, confirmed, failed, duplicate prevention, independent approval unavailable |
| FS-13 | Settings | locality/zone, team/access, flags, templates, AI/operations | preview, confirm, denied, version conflict, rollback availability, partial failure |
| FS-14 | History / notifications | authorized event history, merchant/buyer delivery outcomes | queued, sent, failed, unknown, expired evidence, access denied |
| FS-15 | Existing public link | open current branch page | not published, unavailable, access changed; W03 remains owned by public site |

For each screen family the design handoff must include at least one realistic desktop default, one alternate permission state, one material error/empty state and a representative mobile/reflow state. Financial and consequential actions also require review, stale and unknown-outcome states. Reuse the common state library where the behavior and copy really match; otherwise render a dedicated state. This is a minimum to start design, not permission to skip the original named states.

## 14. Interaction and content rules

### 14.1 Consequential actions

Examples: verify/suspend a branch, publish/archive/merge catalog identity, hide a message, remove a request, decide a case, change a live flag, issue a financial instruction. Before submission show: precise operation and scope; current record state; affected parties and existing obligations; relevant actual amounts; public-facing outcome; reason where required; and “Confirmer” with specific verb. The confirmation screen must use a server-derived fresh preview/version where the existing action requires it. Cancel returns to the record without a mutation. Success appears only after server confirmation. A blocked or unavailable action tells the operator why and who can act, without leaking permission-sensitive data.

### 14.2 French copy and formatting

- Studio uses “vous” or neutral verbs; buyer public pages retain their own approved “tu” copy.
- Use existing localized formatting: e.g. `135 000 F CFA`, `3 décembre à 17 h`, `08:40` for a non-whole time when dictated by the source. Use U+202F between digit groups, U+00A0 before F, punctuation `! ? : ;`, and between hour and `h`. Use established translations and fixtures rather than inferring a new financial meaning.
- Unknown is “Non disponible” or “À vérifier”, not zero. “Aucun résultat pour ces filtres” differs from an actually empty queue.
- Avoid exposing arbitrary raw HTTP errors or provider payloads. Provide a safe error reference when supported.

### 14.3 Search, filter and pagination

Search must describe its scope; debounce is optional and must not compromise explicit submission on weak networks. Server filtering and pagination respect authorization; maintain consistent sort with a stable tie-breaker. If the referenced item disappears, show a neutral missing state and return link. Pagination totals should not reveal inaccessible records. The selected filters are announced and can be cleared individually or together.

## 15. State, concurrency and unreliable connectivity

Every list, record and form must explicitly handle: loading; success; true empty; filtered empty; permission denied; session expired; offline; recoverable server error; stale data; concurrent change; unknown mutation outcome; and missing or removed record. Show last successfully fetched time; stale cached data must be labeled and may not authorize a new transaction. Pending drafts are retained in memory across refresh only where safe; persistent local storage of sensitive case text/evidence requires an explicit security decision and retention policy. Never silently retry a financial or consequential write as a new operation.

**Read:** indicate “Hors connexion” and last refresh. Disable mutations that require server confirmation; provide reconnect and retry. Do not label an unverified cached response as current.

**Concurrent edit:** use an authoritative version or equivalent concurrency token. Show “Le dossier a changé” / “La demande a changé”; preserve operator-entered draft, reload the authoritative record and require a new review. Do not silently overwrite another operator's decision. If access is lost or the record is no longer accessible, hide forms and sensitive draft from the page; do not continue displaying unauthorized evidence.

**Unknown result:** distinguish transport timeout from a rejected action. Show “Action peut-être faite” or the existing operation-specific wording. Retain the original payload, operation ID and idempotency key; provide “Vérifier le résultat” if supported, then retry the identical operation only with the same key. For money, consult the partner/ledger status and do not duplicate an instruction. A material edit requires a new operation only after reconciling the original outcome. Server-side idempotency and retention duration must be implemented and verified for each supported operation; the UI alone cannot guarantee at-most-once effects. If no safe retry contract exists, disable retry and escalate.

**Expired preview:** “L’aperçu n’est plus valable” → “Prévisualiser à nouveau”, preserving the entered reason when access remains authorized. If another actor decided first, show “Signalement déjà décidé” and the actual outcome; do not submit a competing decision. If a changed state makes a previously valid action impossible, clearly show it and return to the current record/queue.

## 16. Accessibility and performance

Semantic landmarks, one H1, logical headings, associated field labels, visible keyboard focus, skip-to-content, keyboard-operable navigation/tabs/dialogs, announced status/error messages, and logical focus return after closing dialogs are required. A dialog must have a title and trapping/return behavior appropriate to its type. Tables use real header associations; mobile stacked rows preserve labels. Maintain readability at 200% and 320 px. Meet WCAG 2.2 AA target for contrast, focus and interaction; test with screen readers and keyboard, not just automated checks. Color never communicates status alone.

Studio should remain usable on limited connections. Paginate long lists, load record data and thumbnails only when needed, compress authorized media and show progress for uploads. Avoid repeated polling that causes unnecessary data use; use existing service refresh contracts and show timestamps. Set measurable budgets after measuring real Studio pages and devices; buyer-app performance goals do not automatically prove Studio performance. Test with slow/intermittent network, low-memory devices and repeated retries.

## 17. Technical implementation contract

### 17.1 Shell and components

1. Create a shared authenticated Studio shell with server-supplied capability map, environment marker, nav and responsive layout.
2. Build reusable queue, filter, list, record header, description list, timeline, evidence link, action panel and decision-review primitives. Components accept data and permissions; they do not infer financial state.
3. Build one server-authorized route/data loader per area, with explicit safe projections. Keep existing underlying services and IDs unless migration is separately approved.
4. Keep primary action handling in dedicated controllers; use a common concurrency/idempotency interface only where the actual backend supports it.
5. Include accessible live regions, localized French formatting and reusable state boundaries.
6. Adopt in slices behind an internal navigation flag, maintaining rollback to existing Studio; keep records and decision endpoints single-source.

### 17.2 Illustrative API shapes — proposed, not existing endpoints

`GET /studio/work-queues` → permitted queues, count, optional last update; no data for inaccessible queues.  
`GET /studio/cases/{id}` → authorized projection, state/version, permitted actions, evidence metadata.  
`POST /studio/cases/{id}/decisions` → decision, reason, reviewed version/preview, operation id and idempotency key; response is authoritative outcome or explicit pending/unknown.  
`GET /studio/operations/{id}` → authorized known outcome where implemented.  
`GET /studio/catalog/proposals` and `GET /studio/finance/transactions` → permission-scoped, paginated summaries with server-side filters.

Actual routes, method names, response codes, consistency models and idempotency behavior must be verified in the repository before use. The server derives actor and authority; never trust client-supplied role, financial total, matching eligibility or permitted action. Do not expose internal paths or evidence URLs in telemetry.

### 17.3 Audit and observability

A consequential action records actor, effective role, target and scope, decision, reason where needed, relevant previous/new state or version, server time, operation ID, preview/reconciliation reference and result. Record source/provider evidence IDs instead of sensitive payloads. View, download and account access follow the existing audit policy. Support operational monitoring of failures and queue age with privacy-safe dimensions; diagnostics must not include message body, budget, number, code or raw evidence.

## 18. Acceptance and QA

The following are release acceptance scenarios. Use seeded, non-real fixtures. Verify both UI behavior and API/data projection; a hidden control is not a successful security test.

1. A permitted operator lands on À traiter and can reach each authorized nonempty queue; forbidden queue/count never appears or returns from the API.
2. Empty queues and filtered-zero results present different copy and recovery. Last refresh is real; a simulated partial failure is visibly partial.
3. At 1280, 390, 320 and 200% text, navigation, the list, case and decision remain readable, keyboard-operable and unclipped.
4. Review a merchant proposal, find an exact published variant, review consent and register it once only when all existing conditions are met; absent consent does not register it.
5. A store-uploaded reference image never automatically becomes the published official product image; publication fails visibly if required catalog validation fails.
6. A draft/archived/incorrect model cannot be approved as an exact match; AI suggestions cannot silently merge products or relax hard requirements.
7. Import dry run makes no mutation; a partial import shows exact successful and failed rows; retry does not duplicate successful entries.
8. A permitted shop verification decision identifies the specific branch, records actor/reason and displays actual notification status. Other branches and historical obligations remain intact.
9. Support can add an internal note and, where authorized, send a separate buyer-visible message; the two visibility scopes cannot be confused or accidentally interchanged.
10. An internal-only team case has no buyer message action. A resolved case shows outcome and actual relevant amounts; appeal displays existing decision while pending.
11. Buyer-account search is masked, case/reason-scoped, time-limited and rate-limited; self-access is blocked; budgets, private notes and pickup codes are absent from API payloads.
12. Reported message response contains only the reported message and report, not other messages or buyer identity; hiding produces the allowed placeholder for both sides and resolves open reports as specified.
13. A reported request has no buyer name/phone/private budget/account payload. Removal requires reason and confirmation and uses “retirée”; dismissal leaves it unchanged.
14. A support-only role cannot decide a report or issue a monetary action by direct API call. Unauthorized deep links and modified client roles also fail.
15. Two operators act on the same record: the second sees the actual final state; no lost update; safe unsent draft is retained only while access persists.
16. A timeout after a server-committed decision does not create a second decision when the identical idempotency key is retried. If the server cannot provide this guarantee, retry is disabled and escalation shown.
17. A provider timeout stays unknown until checked; no duplicate refund or invented confirmation. Ledger, refund obligation, holds and provider evidence agree in test fixtures.
18. Exceptional manual release cannot be completed by one person without required independent approval; a solo pilot without a partner approver blocks it.
19. Closing a funded campaign uses the actual final snapshot; UI cannot edit frozen tiers or final price. Accepted-zone counts are not added as unique participants.
20. A flag freeze does not stop access to existing refunds, support, disputes or pickup. Zone changes preserve historical transaction snapshots.
21. Page events/logs do not contain buyer private budget, full phone, OTP, pickup code, raw message, evidence URL or provider payload.
22. Existing links navigate to equivalent authorized records after migration; return to queue restores filters and original data is not mutated by the redesign.
23. Full keyboard run, screen-reader labeling, 200% zoom, focus recovery and minimum touch target checks pass; states are not identified by color alone.
24. Verify an in-budget catalog match is displayed first in the consumer product flow and buyer consent is required before sending a request below listed price; Studio preserves those records and does not expose private budget. This is a cross-product regression test, not a new Studio feature.

## 19. Delivery, design handoff and launch

### Phase 0 — Inventory and baseline

Read the linked repository's current `AGENTS.md`, Studio routes, API permissions, `design/reference/INVENTORY.md`, current brand tokens, components, strings and screenshots. Generate an old-route/state → new location → source service → role → test mapping. Confirm which screens/controls are real versus design-only. Compare current implementations against source handoffs; record discrepancies and owner. Capture baseline task timings and usability observations with actual operators.

### Phase 1 — Design the shared system and five core screens

Build the shell, typography and common states; design FS-01 to FS-05 at 1280 and representative 390/320/200% variants. Prototype queue → record → action → return, support note vs buyer message and report decision. Run short observed tests with founder and at least one intended operator when available; record confusion and changes. The founder's sign-off is a product-review milestone, not a claim it already happened.

### Phase 2 — Migrate catalog and shops

Move proposal review, catalog search/edit/publish, images, schema, import/indexing and shop verification. Implement and test preexisting eligibility, consent and branch-scoped behavior. Reconcile all old deep links.

### Phase 3 — Migrate assistance and reports

Move cases, restricted accounts, appeals and all report types. Verify data projections and race/timeout cases. Compare against Handoff 4 Part 8's exact state list, including reported requests/messages/reviews, specific 390/320/200% states, and cross-links to existing public W03; retain the remaining earlier handoff states too.

### Phase 4 — Migrate finance and settings

Expose only existing, authorized flows. Test with synthetic/provider sandbox evidence; do not use live funds to validate. Require independent money-release approval or keep it disabled. Verify accessible refund and support paths when paid joins are frozen. Activate paid operations only after separate partner and finance readiness.

### Phase 5 — Pilot, review and rollout

Run the acceptance set, accessibility and low-connectivity tests; reconcile state inventory and screen screenshots; measure task completion and errors. Roll out internally by role behind a reversible navigation flag. Before expanding, compare old and new views for identical authorized data, review audit events and resolve discrepancies. If a release is rolled back, do not roll back transaction records or issue compensating financial instructions; keep one authoritative backend and recheck operational outcomes.

**Suggested success measurements, targets to be established after baseline:** time to find a queue item, time to complete a common task, percentage completed without assistance, number of navigation reversals, errors/unauthorized attempts, accessibility defects and weekly operator feedback. Simplicity must not be measured by removing disclosures or weakening safe review.

## 20. Design deliverables and release gates

Deliver a versioned design file and implementation pack with: desktop frame per current required state; 390 px, 320 px and 200% variants as required by the source inventory; labeled flow and action outcomes; reusable components and token mapping; French copy/strings and localization rules; accessibility notes; no-live-data fixtures; route/state migration matrix; capability matrix linked to real server permissions; screenshots and test evidence. For the Handoff 4 Part 8 source, retain all 49 named states and original order as traceable entries, plus its applicable reference variants. If the UI has been reorganized, explain where each state now appears instead of keeping old layouts merely to match names. Use only approved reference fixtures and labeled missing-photo states for source-handoff comparison; do not insert stock or generated photographs into those evidence frames.

**Release blockers:** unaccounted-for original capability/state; exposed restricted data; missing server authorization; unsupported financial decision; missing audit; unsafe retry; failed independent approval gate; loss of a historical reference; inaccessible core task; unresolved migration parity; or failure of appropriate tests. The design cannot claim legal or provider compliance without the relevant review.

## 21. Open questions and assumptions

1. **Repository truth:** confirm actual implementation, routes, design assets, available permissions, account expiry and supported retry/preview contracts before coding. This spec has not inspected or changed the repository.
2. **Capabilities and staffing:** confirm exact production role grants and who can independently approve exceptional financial actions. Solo founder plus no qualified approver means disable the exceptional release.
3. **Existing operations:** inventory campaign, price, notification and AI controls and determine their real readiness; designs do not authorize unimplemented functions.
4. **Retention/deletion and evidence:** confirm approved retention schedules, access duration and implementation stage before promising dates or enabling final deletion.
5. **Partner and finance:** confirm actual provider contract, reconciliation identifiers, fees, refund obligations, settlement, failure recovery and notice wording. Do not infer these from UI mockups.
6. **Public storefront:** current source includes W03 pages; this spec links to them without making a branch page a new merchant-acquisition strategy. Preserve their existing functionality, including no-JavaScript retry.
7. **Visual validation:** values above are proposed layout dimensions. Actual brand tokens and final screen designs require validation against the latest brand repository and founder review.
8. **Older source conflicts:** the Dec 5 build document includes earlier category-level routing language. The later founder-managed catalog addendum and later buyer flow govern; strict compatible-product matching and buyer-initiated below-price requests must be preserved.

## 22. Sources consulted

- `Mon_Bro_Marketplace_Build_Specification_V1.md`, particularly §§14, 17, 19, 20, 21, 32–39; older documented rules are superseded where later founder decisions conflict.
- `Mon_Bro_Catalog_AI_Implementation_Spec_V1.pdf`, catalog identity, proposal workflow, imagery and eligibility.
- `Mon_Bro_Handoff_4_Part_8_Studio_Assistance.pdf` and the corresponding Handoff 4 Part 8 brief, including S01, S04, S05 and W03 requirements.
- `Mon_Bro_Handoff_4_Part_7_Studio_Catalogue.pdf`, reference for catalog product and proposal workflows.
- Available Mon Bro conversation context: the founder's request for a simpler Studio, the proposed six destinations, and current marketplace and AI constraints.

**Evidence limit:** These sources and available conversation excerpts were consulted; the full original chat, all prior handoffs and current repository were not fully available for this document. An inventory and repository audit is therefore an explicit delivery gate, not a completed task.
