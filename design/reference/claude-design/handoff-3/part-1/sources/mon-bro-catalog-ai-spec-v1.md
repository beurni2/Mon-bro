<!-- Markdown edition of the founder's Mon_Bro_Catalog_AI_Implementation_Spec_V1.docx (SHA-256 f2355ba7b4e60aaf2ee682dd42257b7ae22cb00bdecb3262dce53500fedf21b1, listed in docs/reference/MANIFEST-ai-catalog-v1.sha256; the founder keeps the Word file), converted with pandoc 3.1.3 on 10 December 2026. Its words were checked against the PDF edition in docs/reference/ai-catalog-v1/, which is canonical (docs/reference/README.md). The only changes: the code samples became code blocks and the one-cell callout boxes became quotes. Cite it as "cat §8.1" (its numbered subsections), by test ("CAT-03"), or by the PDF's page ("cat p8"). -->

PRODUCT IMPLEMENTATION SPECIFICATION / V1.0

Mon Bro

# Founder-managed product catalog & AI integration

December 10, 2026 • Burkina Faso • Buyer app / Espace Pro / Founder Studio

One shared product identity. Merchants select what they sell. Buyers describe what they need. Mon Bro connects them accurately, with a clean, consistent product presentation.

> **Core rule: shop categories determine which catalog items a merchant sees. Only explicitly registered, compatible products grant access to a buying request or Buying Plan opportunity.**

## Document status and authority

Implementation addendum to Mon Bro V1 and the AI Shopping Intelligence V1 specification. The founder-directed catalog, explicit product selection, official photography and strict request eligibility are requirements. Detailed implementation defaults are proposed unless noted otherwise. This addendum supersedes conflicting earlier AI catalog and matching rules; it does not replace the marketplace’s payment, geographic or brand specifications.

## Contents

| **Section** | **Subject**                         | **Page** |
|-------------|-------------------------------------|----------|
| 1           | Overview & scope                    | 1        |
| 2           | Catalog identity model              | 2        |
| 3           | Founder Studio workflows            | 3        |
| 4           | Images & media policy               | 4        |
| 5           | Merchant onboarding & Mes produits  | 5        |
| 6           | Missing-product submissions         | 6        |
| 7           | Search & AI matching                | 7        |
| 8           | Request eligibility & delivery      | 8        |
| 9           | Le Prix du Jour integration         | 9        |
| 10          | Les bons plans integration          | 10       |
| 11          | Storage & data integrity            | 11       |
| 12          | API & event contracts               | 12       |
| 13          | Security, costs & operations        | 13       |
| 14          | Migration & implementation sequence | 14       |
| 15          | Screen inventory & acceptance tests | 15       |
| 16          | Release decisions & review          | 16       |

IMPLEMENTATION SPEC / 02

# Catalog identity model

Define exactly what is shared, what is merchant-specific and what a buyer is selecting.

## 2.1 Separate product concepts from saleable variants

CatalogProduct represents a founder-published generic product family or an exact product/variant. A generic family describes an acceptable need (Smart TV 43 pouces); an exact variant identifies a commercial item (brand, model, configuration and material distinguishing attributes). Families can contain exact products without implying every variant is equivalent. The founder defines approved relationships; AI cannot create compatibility relationships by itself.

| **Entity**          | **Purpose / authoritative fields**                                                                              |
|---------------------|-----------------------------------------------------------------------------------------------------------------|
| Category            | Hierarchy; category schema; allowed attributes and units.                                                       |
| ShopType            | Curated category/family associations; onboarding filter only.                                                   |
| Catalog family      | Generic name, required attributes, aliases, representative image.                                               |
| Catalog variant     | Brand/model, normalized attributes, exact or approved representative image; stable ID.                          |
| Branch product      | Merchant branch, selected variant, condition, sales status, availability and timestamps.                        |
| Commercial records  | Private offers, valid price quotes, Offering Plan inventory and terms. Never stored as universal catalog facts. |
| Buying requirements | Family or variant reference plus confirmed constraints; desired price and private maximum kept distinct.        |

## 2.2 Compatibility and precision

A merchant can register an exact variant, or a founder-approved generic saleable entry for unbranded goods with a sufficiently precise attribute set (e.g., local millet, 50 kg, defined grade). Selecting a broad family for branded electronics is not proof of selling a particular model. A buyer may choose a generic family when brand is flexible. Exact-model requests require the exact ID or a founder-verified equivalent; mandatory attributes remain binding.

## 2.3 Product lifecycle

Draft → review → published → archived. Only published versions support new registrations and public discovery. Correct spelling or photo quality through versioned updates. A materially different model, pack size or specification creates a different identity, not an overwrite. Archive prevents new activity; preserve all prior references, transaction snapshots and dispute evidence.

> **Proposed design default: family/variant hierarchy and approved generic saleable entries. No category-only or family-only wildcard registration.**

IMPLEMENTATION SPEC / 03

# Founder Studio workflows

The founder maintains product identity, category definitions and official visual assets.

## 3.1 Catalogue Mon Bro

| **Module**               | **Required operations**                                                                                               |
|--------------------------|-----------------------------------------------------------------------------------------------------------------------|
| Catégories / Attributs   | Create hierarchy; required/optional fields, enums, units, normalization and comparison rules. Version schema changes. |
| Types de boutiques       | Map types to visible categories and collections; preview merchant selection results.                                  |
| Catalogue / Marques      | Create family, variant, brand, aliases, model references; search, edit, archive, publish.                             |
| Photothèque              | Upload approved images, crop/preview, choose main image, record rights and identity accuracy.                         |
| Importation              | CSV + image manifest, dry run, duplicate detection, row errors, idempotent batch execution.                           |
| Produits proposés        | Review missing product submissions, link/merge, request changes, reject or publish.                                   |
| Indexation / Historique  | Track embedding status, content versions, audit trail and failed jobs.                                                |
| Recherches sans résultat | Aggregated, privacy-safe unmet search demand by category and normalized product; no raw customer details.             |

## 3.2 Create and publish

Select category → choose family or exact variant → fill normalized required attributes → attach approved photo → run duplicate and validation checks → preview mobile cards → publish. A published record needs an approved main image (or an explicitly approved representative image) and valid category schema. Publishing enqueues indexing; exact lookup and normal registration must still work while indexing is pending.

## 3.3 Bulk entry and duplicate checks

Use stable external import keys scoped to the source. Normalize brand spelling, model references, units, pack quantity and barcode/GTIN where available. Barcode is optional; do not treat an unverified barcode as sufficient identity. Show probable duplicates by exact attributes and semantic search, but a founder approves merging. Dry runs do not mutate data; successful rows can be retried without duplicates.

Proposed pilot: seed high-demand product families and exact variants in selected categories; use merchant feedback and failed-search aggregates to prioritize expansion rather than requiring exhaustive nationwide coverage before launch.

IMPLEMENTATION SPEC / 04

# Approved photography

Clean public product presentation without misrepresenting the item being sold.

## 4.1 Image source policy

| **Surface**                  | **Image rule**                                                                                                                 |
|------------------------------|--------------------------------------------------------------------------------------------------------------------------------|
| Catalog / buyer selection    | Use founder-approved main product image with correct identity.                                                                 |
| Buying Plan card             | Exact photo for exact selection; representative photo for generic family; clean category placeholder if unresolved (proposed). |
| Offering Plan card           | Approved image for selected registered variant; never arbitrary buyer/merchant upload.                                         |
| Private merchant offer       | Official hero plus separately labeled actual-item images when needed, especially used items or visible defects.                |
| Buyer reference / submission | Private reference for identification or moderation; never public hero by default.                                              |
| Share card / public link     | Same approved image policy and plan state; no unreviewed upload.                                                               |

## 4.2 Proposed image pipeline

Accept JPEG, PNG or WebP, verify actual file type and dimensions, scan malicious content, remove EXIF/GPS, and create sanitized output. Initial recommendation: square neutral-background image with consistent padding and object-fit contain; target source 1200×1200 or larger where practical; generate 160, 320, 640 and 1200 px derivatives. Do not crop out product features or alter brand/model identity. Keep original privately for review. Public CDN serves only approved derivatives; versioned URLs support cache invalidation.

Record asset ID, checksum, rights basis/source, uploader, product association, approval actor/time, exact versus representative classification, localized alt text and version. Use owned, licensed or otherwise authorized images. Do not scrape retailer/manufacturer photos without permission. Reject overlays, contact numbers, misleading branding or incorrect variants.

## 4.3 Immutable commercial identity

At offer/plan confirmation store product version, display name, selected attributes, condition and approved media reference. If an image is corrected for rights or safety, hide/revoke the affected asset and display an approved replacement or placeholder; do not alter the agreed product identity. Existing payment, refund and dispute records remain intact.

> **A polished catalog photo is not evidence of actual stock, current condition or warranty. Label representative photos and require actual-item evidence when the existing offer rules call for it.**

IMPLEMENTATION SPEC / 05

# Espace Pro: select products

Merchant onboarding and ongoing inventory registration should be fast and explicit.

## 5.1 Branch-specific flow

- Merchant chooses or confirms the physical branch and shopping zone; existing verification and staff permissions apply.

- Select one or more shop types. The backend loads relevant published catalog families and variants; nothing is registered automatically.

- Browse by subcategory, search text or voice, filter brands/variants, select only products sold at that branch. The selection survives pagination and interrupted connectivity.

- Choose exact variant and condition where applicable. Confirm the selection summary and explicitly save. Availability may remain unknown; no compulsory price or stock quantity at onboarding.

- Mes produits displays registered items, official thumbnails, branch, condition, active/inactive status and availability. Merchants may add, pause or remove items.

## 5.2 Interaction contract

| **UI state**         | **Behavior / sample French copy**                                                                                   |
|----------------------|---------------------------------------------------------------------------------------------------------------------|
| Choose shop type     | « Quel type de boutique avez-vous ? » Multi-select; categories are a navigation aid.                                |
| Select catalog items | « Quels produits vendez-vous ? » Product image, exact name, variant and checkbox; show selection count.             |
| Confirm              | « Enregistrer mes produits »; review branch and selections. No preselected product claims.                          |
| Search empty         | « Mon produit n’est pas dans le catalogue » opens submission workflow.                                              |
| Manage inventory     | « Mes produits »; filter branch, active, unavailable, pending. Bulk pause or re-confirm with explicit confirmation. |
| Network failure      | Retain local selection; retry with same idempotency key. Only server-confirmed registrations become active.         |

## 5.3 Multi-branch and ongoing changes

A merchant may copy a selected set to another branch only after reviewing and confirming the destination branch’s actual assortment. Each branch has separate availability and eligibility. Deactivating or removing a product blocks new requests and offers immediately; do not erase already accepted commitments. An active Offering Plan must retain its allocated inventory and obligations; follow the existing cancellation/dispute process if stock cannot be supplied.

IMPLEMENTATION SPEC / 06

# Missing-product submissions

Allow catalog expansion without enabling merchant spam or uncontrolled public photography.

## 6.1 Proposed review workflow

Merchant selects « Ajouter un produit non répertorié » from Mes produits. Enter name, reference, category and attributes by text or voice. AI searches exact identifiers and approved synonyms, then proposes possible existing entries. Merchant may select an existing product or confirm a genuinely missing one. Reference photos are optional unless needed to verify identity. They are private evidence, not official public images.

| **State**              | **Meaning / permitted action**                                                                                                      |
|------------------------|-------------------------------------------------------------------------------------------------------------------------------------|
| Draft                  | Editable, not registered, not searchable publicly.                                                                                  |
| Pending / under review | Saved in Mes produits as pending. No access to requests or plan opportunities on this basis.                                        |
| Needs information      | Founder requests missing identity/specification or rights evidence; submitter can respond.                                          |
| Approved               | Founder publishes a new official product; explicit original merchant selection intent is revalidated for the same branch/condition. |
| Merged                 | Founder links to existing exact identity; if materially different, require merchant confirmation before registration.               |
| Rejected / withdrawn   | Reason visible to submitter; no registration or eligibility. Allow corrected resubmission.                                          |

## 6.2 Approval and activation

Proposed default: capture an explicit “register at this branch if approved as described” consent at submission. On approval, create the branch registration atomically only if approved identity and condition match the reviewed submission, branch is still authorized, and consent remains valid. Otherwise return to merchant for selection. Do not reveal previously hidden requests until the registration is active and the server rechecks current eligibility. Duplicate submissions are grouped internally without exposing other merchants’ private details.

## 6.3 Buyer missing-product requests

Proposed default: buyers can describe an unlisted product in the selected feature and submit a catalog suggestion. Preserve a private draft; do not publish an unmatched individual request to broad category merchants. A Buying Plan may remain a draft with a clean category placeholder until a founder-approved match or product identity exists. On approval, ask the buyer to review the resolved identity and publish explicitly. Prix du Jour requires a published comparable variant; no invented price quote.

> **Pending products never unlock requests. Founder review is a recommended V1 gate; the buyer draft/placeholder policy is proposed, not yet an explicit founder decision.**

IMPLEMENTATION SPEC / 07

# AI-assisted product search

One shared catalog and semantic index; three isolated shopping experiences.

## 7.1 Search pipeline

1\. User explicitly enters the feature; input may be text or editable voice transcription. 2. Server assigns the mode and loads only its allowed schema. 3. AI extracts explicit needs and unresolved attributes; validated cached interpretations may be reused. 4. Retrieve published official catalog candidates through exact lookup, aliases, normalized attributes and embeddings. 5. Display official photos and variant details; ask meaningful questions if uncertain. 6. Buyer confirms family/variant and requirements. 7. Feature service retrieves only authorized commercial records or prepares the intended draft.

| **Mode**        | **Allowed results**                                                                                                                                    |
|-----------------|--------------------------------------------------------------------------------------------------------------------------------------------------------|
| Trouve-moi ça   | Official product candidates and eligible registered merchant product matches; private request review. No collective or ordinary price recommendations. |
| Le Prix du Jour | Eligible standardized catalog variants and valid equivalent price quotes; Demander le prix.                                                            |
| Les bons plans  | Only within the plans window: catalog selection, compatible Buying Plans and active Offering Plans. No other-feature suggestion.                       |
| Espace Pro      | Catalog registration, own eligible private offers, price confirmation or plan creation within the selected merchant workflow.                          |

## 7.2 Hybrid retrieval and validation

Index one vector per approved searchable catalog content version. Use normalized exact identifiers first, then lexical/alias and semantic retrieval. Merge/deduplicate candidates and filter mandatory attributes, category, condition, feature scope, branch/zone and status. Unknown required attributes are not a confirmed match. Retrieval scores are internal relevance signals, not displayed compatibility percentages. Inexact candidates may be shown as clarification options to the buyer, never as authorized merchant recipients.

## 7.3 Structured guidance

Use the existing proposed single language model, single embedding model and one cloud transcription model; no additional model required. Server validates schema, allowed actions and category attributes. Voice uses on-device recognition where supported and disclosed cloud fallback; confirm critical numbers. Native UI renders approved questions, official thumbnails and editable review. No AI editorial merchant comparison, automatic publication, cross-feature context sharing or unauthorized zone change.

IMPLEMENTATION SPEC / 08

# Strict request eligibility

The server, not the AI, controls which merchants may see or act on demand.

## 8.1 Access predicate

``` text
eligible(branch, demand) =
approvedMerchant(branch) AND activeBranch(branch)
AND branch.zone IN demand.acceptedZones
AND demand.isOpen AND exists(activeRegistration r:
r.branchId = branch.id AND r.catalogVersionIsEligible
AND productIdentityCompatible(r, demand)
AND allMandatoryAttributesSatisfied(r, demand)
AND conditionCompatible(r, demand)
AND r.availability != "unavailable")
```

For Buying Plans, evaluate the zone and constraints per active uncommitted participant; grant the opportunity only if at least one is eligible and the merchant has a compatible registered product. Count distinct eligible participants, not summed zones. A merchant’s unknown current stock may qualify for request access, but stock must be confirmed before an offer. A missing or unverified required specification never qualifies as a proven match.

## 8.2 Examples: buyer requests a new Smart TV 43″ with Wi-Fi

| **Branch registration**                   | **Outcome**                                               |
|-------------------------------------------|-----------------------------------------------------------|
| Hisense 43″, Wi-Fi, new, in selected zone | Eligible. Confirm stock, warranty and price before offer. |
| TCL 43″, Wi-Fi unknown                    | Not eligible until required attribute is verified.        |
| Electronics shop; no TV registered        | Denied, even for manual browsing or direct links.         |
| 32″ TV only / used TV only                | Denied: conflicting mandatory requirements.               |
| Exact compatible TV, wrong zone           | Denied unless buyer explicitly expands applicable zones.  |
| Pending product submission                | Denied until approved and registered.                     |

## 8.3 Enforce everywhere

Apply predicate at notification generation, merchant request list, search, detail fetch, offer draft and offer submission. Never rely on a cached notification or client filter. Recheck on changed registration, zone, demand status or catalog revision. Return generic 404/denied response for unauthorized IDs. Remove stale opportunities; notifications must contain minimal content and deep links must reauthorize. Existing sent offers/commitments keep lawful transactional access under the existing marketplace policy, without allowing unrelated new access.

Buyer maximum budget remains private: use it for buyer-side filtering or offer validation as required, not merchant access payloads. Never expose competing private offers. Unknown price is not affordability confirmation.

IMPLEMENTATION SPEC / 09

# Le Prix du Jour

Standardized everyday-product comparison, based on equivalent catalog identities.

## 9.1 Buyer flow

Enter Le Prix du Jour → describe product by text or voice → confirm catalog type, grade, brand and pack size → view official image and valid branch quotes within selected zones. AI only clarifies the comparable product. Show lowest participating confirmed price, not a guaranteed citywide minimum. Different grades, brands, weights or package quantities must not be merged into a single identical-product comparison.

## 9.2 Merchant flow

Merchant selects Prix du Jour-eligible products already registered at the branch. Confirm or update today’s prices in bulk or individually. Each quote references a specific approved comparable variant, currency FCFA, amount, branch, availability and confirmation/expiry timestamps. The existing 24-hour validity rule remains in force if established by the master spec; server time controls expiry. Changes to prices do not re-embed the product.

| **Situation**                          | **Expected behavior**                                                                          |
|----------------------------------------|------------------------------------------------------------------------------------------------|
| Same 5 L oil variant, two shops        | Display both current eligible quotes using the same official product photo.                    |
| Different brand or pack size           | Display separate variants; no implied equivalence.                                             |
| No fresh quote                         | « Aucun prix récent dans tes zones »; allow Demander le prix to relevant registered branches.  |
| Merchant has category only             | No request or quote until eligible product registration.                                       |
| Private negotiated offer               | Never becomes a public quote automatically.                                                    |
| Archived product or unavailable branch | Exclude from new price comparison. Retain history of existing transactions under master rules. |

## 9.3 Data and matching rules

Only published variants explicitly enabled for Prix du Jour are comparable. Use category schema to define comparison identity. Generic saleable staples are allowed only when the founder defines a precise equivalent grade and unit. A price inquiry is not a purchase commitment or collective plan membership. Coalesce duplicate inquiries under the existing notification policy; keep user consent and zone coverage independent.

> **The official catalog standardizes identity. The merchant’s valid price quote is the only source of current price.**

IMPLEMENTATION SPEC / 10

# Les bons plans

Clean plan cards with official photographs, without changing the collective purchase rules.

## 10.1 Plan d’achat

Buyer enters Les bons plans and taps Créer un plan d’achat. AI guides selection of a published generic family or exact variant, using the official photo. Buyer confirms specifications, condition, desired price, any private maximum, quantity and accepted collection zones. Within this feature only, retrieve compatible existing Buying Plans before publishing; buyer chooses whether to join or create. No automatic joining or merging. A participant’s own accepted zones and constraints govern eligibility.

## 10.2 Plan d’offre

Merchant chooses a compatible active registered product at the relevant branch, whether creating independently or responding to a Buying Plan. Inherit approved image and identity; merchant confirms actual stock, quantity allocation, maximum price, decreasing price tiers, minimum participants, mandatory upfront payment, deadline, pickup branch, warranty and conditions. Backend validates and stores immutable product/term snapshot on publication and protects existing commitments against changes.

| **Display field**                             | **Source**                                                                                                  |
|-----------------------------------------------|-------------------------------------------------------------------------------------------------------------|
| Hero / title / specifications                 | Approved catalog asset and selected product version; representative label where applicable.                 |
| Desired price / interested members            | Buying Plan requirements and unique eligible membership records; not paid buyers.                           |
| Maximum / provisional / lowest possible price | Authoritative Offering Plan tier engine; clearly distinct.                                                  |
| Acompte / total / remaining balance           | Payment rules and validated merchant terms; no AI calculation.                                              |
| Warranty / pickup / deadline                  | Merchant-confirmed plan data and branch record.                                                             |
| Merchant proposal list                        | Uniform factual cards; buyer-controlled sorting only. No “Ce qu’il faut savoir”, AI ranking or endorsement. |

## 10.3 Financial boundaries

Joining a Buying Plan expresses interest. Accepting an Offering Plan requires the existing confirmed mobile-money-backed commitment; unpaid/pending payments do not count. Stock allocation, confirmed participant counts, final prices, refunds, settlement and no-show rules remain under the existing payment specification. AI cannot authorize payment, modify terms or reprice commitments. Missing catalog identity or image blocks new Offering Plan publication until approved; proposed for V1.

IMPLEMENTATION SPEC / 11

# Storage and data integrity

Proposed relational contracts; adapt identifiers to the existing Mon Bro schema.

| **Table / key fields**                | **Constraints / ownership**                                                                                                                |
|---------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------|
| catalog_categories / category_schemas | Parent hierarchy; versioned attribute definitions and normalized units.                                                                    |
| shop_types / shop_type_categories     | Many-to-many visibility; never eligibility.                                                                                                |
| catalog_products                      | UUID, parent_id, kind, category_id, brand_id, normalized_model, status, current_version_id; unique canonical identity within schema.       |
| catalog_product_versions              | product_id, version, attributes JSONB, title, aliases, comparison_key, photo_id, searchable_hash, published_at; immutable version records. |
| catalog_media                         | asset_id, checksum, derivatives, rights, approval, classification, version; approved public delivery only.                                 |
| branch_products                       | branch_id, catalog_product_id, condition, active, availability, quantity, confirmed_at; unique branch + product + condition.               |
| product_submissions                   | submitter, branch, proposed attributes, reference assets, state, consent, resolved_product_id, revision; scoped access.                    |
| catalog_embeddings                    | product_version_id, model_id, searchable_hash, vector; unique model + searchable hash; current version retrieval only.                     |
| commercial snapshots                  | Existing offers, quotes and plans reference product ID/version, immutable committed terms; preserve financial FK integrity.                |
| outbox / audit                        | Idempotent jobs, actor, operation, resource, revision and timestamp; no sensitive raw audio in audit.                                      |

## 11.1 Integrity and concurrency

Use foreign keys, unique constraints and atomic upserts. Branch registration requires published identity and branch write authorization. Do not physically delete referenced catalog records. Archive or merge via versioned mapping, audit and revalidation; incompatible variants never auto-merge. Existing commitments use their snapshot, not live mutable catalog fields. For stock or product deactivation use transactional checks with existing plan/reservation allocation services.

## 11.2 Versioning and index consistency

Separate visual version changes from searchable content changes. Regenerate vectors only when normalized searchable identity changes. Reject stale indexing jobs by checking version/hash before commit. Exact search must work during pending indexing. Apply authoritative filters after candidate retrieval; do not trust an approximate index as access control.

IMPLEMENTATION SPEC / 12

# API and event contracts

Illustrative REST routes, not verified existing repository endpoints.

| **Route (method)**                           | **Purpose / authorization**                                             |
|----------------------------------------------|-------------------------------------------------------------------------|
| GET /v1/catalog/products                     | Published results, scoped filters, cursor pagination, approved media.   |
| GET /v1/catalog/shop-types                   | Shop type/category mapping.                                             |
| POST /v1/pro/branches/:id/products:batch     | Explicit confirmed selections; branch write authorization; idempotency. |
| PATCH /v1/pro/branches/:id/products/:id      | Availability, condition or active state; validated revision.            |
| POST /v1/catalog/submissions                 | Merchant/buyer submission; private reference assets.                    |
| GET /v1/catalog/submissions/:id              | Submitter or authorized reviewer only.                                  |
| POST /v1/studio/catalog/products             | Founder draft creation; catalog permission.                             |
| POST /v1/studio/catalog/products/:id/publish | Schema, rights, duplicate and image validation; audited.                |
| POST /v1/studio/submissions/:id/resolve      | Approve, merge, request info or reject with revision.                   |
| Existing feature AI endpoints                | Search/review within current mode only; no commercial mutation.         |
| Existing merchant demand endpoints           | Reauthorize strict product eligibility every request.                   |

## 12.1 Registration example

``` text
POST /v1/pro/branches/b1/products:batch
Idempotency-Key: <client-generated-key>
{ "selections": [
{ "catalogProductId": "p43", "condition": "new" }
], "confirmed": true }
```

Server validates published identity, allowed condition and branch permissions; returns per-item registered/unchanged/rejected results and current revision. A batch may partially succeed with explicit row errors; retry safely. Never treat a failed row as active.

## 12.2 Events

catalog.published / changed / archived → index or invalidate; branch_product.registered / deactivated / availability_changed → refresh eligible demand; submission.resolved → notify submitter and optionally activate approved registration; buying_intent.published / buying_plan.published → scoped matching; plan.payment_confirmed → existing deterministic tier engine. Use transactional outbox and idempotent consumers; no AI call on ordinary stock/price changes.

IMPLEMENTATION SPEC / 13

# Security, cost and operations

Keep the catalog trustworthy and the lightweight AI economically sustainable.

## 13.1 Authorization and privacy

Separate founder catalog publishing permission, merchant branch write permission and buyer request ownership. The public catalog exposes approved assets and non-sensitive product facts only. Pending submissions and reference photos remain private via short-lived authorized access. Never send phone numbers, payment credentials, private competing offers or irrelevant personal data to AI. Treat descriptions as untrusted text; validate extraction against category schema and feature allowlists. Enforce rate/concurrency/size controls against abuse without arbitrary daily search credits.

## 13.2 Cost model

For an illustrative 10,000 merchants × 200 registrations, two million branch-product associations can reference 25,000 unique catalog entries: 98.75% fewer initial product indexing operations versus indexing every registration individually. This is an indexing workload comparison, not total AI cost savings. Buyer understanding, voice, missing products, database, media storage/CDN and operational review still cost money.

| **Operation**                        | **Inference policy**                                                                                          |
|--------------------------------------|---------------------------------------------------------------------------------------------------------------|
| Merchant selects existing product    | No language or embedding call.                                                                                |
| Catalog publish / identity edit      | One embedding per unique searchable version; optional AI drafting, founder verifies.                          |
| New free-text search                 | Language extraction when needed; query embedding for semantic retrieval; reuse validated exact-context cache. |
| Structured selection / price / stock | No generative AI; deterministic logic.                                                                        |
| Voice search                         | Native recognition if supported; one approved cloud fallback with consent.                                    |
| Plan membership / payments           | No inference; backend events and calculations.                                                                |

## 13.3 Operational metrics

Track cost by mode and model, inference/cache hit rates, native voice success, index latency/failure, catalog coverage, selection completion, unmatched searches, submission review backlog, duplicate merges, merchant irrelevant-request reports and denied eligibility attempts. Initial proposed alert thresholds: 50/80/100% of monthly AI budget; queue oldest-age alert based on founder capacity. Never show false product matches to reduce no-result rates.

Provider pricing, privacy terms, throughput and local French/voice quality are not revalidated in this catalog addendum; use earlier AI stack as candidate and confirm before release.

IMPLEMENTATION SPEC / 14

# Migration and delivery sequence

Replace the earlier merchant-authored listing assumptions without losing commercial history.

## 14.1 Supersession map

| **Earlier AI specification area**        | **Replacement**                                                                                         |
|------------------------------------------|---------------------------------------------------------------------------------------------------------|
| Merchant product registration (§7)       | Founder catalog selection first; AI-assisted submission only for missing identities.                    |
| Embedding storage and matching (§8)      | Shared catalog embeddings, branch product joins; no routine per-merchant product embedding.             |
| Individual request matching (§9.4, §9.6) | Remove category-only/manual fallback access. Enforce strict registration before all request access.     |
| Prix du Jour (§10)                       | Use approved comparable catalog identities and existing valid quotes.                                   |
| Plans (§11)                              | Use selected official products and approved images; no cross-feature guidance or editorial comparisons. |
| Backend/data/jobs (§15–17)               | Reuse catalog product versions, branch registration, submission workflow and event-based eligibility.   |

## 14.2 Migration if merchant records already exist

Inventory existing schemas and data. Export current products, offers, price quotes and plans. Deduplicate exact identities with founder approval; create versioned canonical records; map branch products only after verified correspondence and merchant confirmation when ambiguous. Keep legacy IDs and immutable transaction snapshots. Unmapped active products enter private review, not a public or category-only access state. Backfill vectors, verify counts and reconcile outstanding commitments. Enable strict authorization before new catalog-based demand is exposed. Roll back search UI or index safely if needed, but never restore category-only access or erase financial obligations.

## 14.3 Delivery phases

A — Catalog schema, Studio editor and media pipeline. B — Merchant shop-type onboarding, branch selection, pending submissions. C — Shared indexing and strict request ACLs; migrate existing registrations. D — Buyer guided selection and Prix du Jour. E — Collective plans and immutable image/product snapshots. F — Bulk imports, observability, regression and pilot. Security and audit from phase A; payment-partner readiness remains an independent launch gate.

Do not attempt to populate all national products at once. Seed the most common categories first, then expand by demand and merchant submissions. Track coverage and review throughput before broadening the pilot.

IMPLEMENTATION SPEC / 15

# Screen inventory and acceptance tests

Implementation handoff states and release-blocking scenarios.

| **Surface**    | **Required screen/state coverage**                                                                                                                                                                                                                                          |
|----------------|-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Founder Studio | Category schema; shop types; catalog list/editor; family/variant; media approval; bulk import preview/errors; submissions queue/detail; duplicate resolution; archive; index status; unmet demand aggregates.                                                               |
| Espace Pro     | Branch selection; shop type selection; catalog browser/search; variant/condition selection; selection review; Mes produits; missing item draft/pending/needs information/approved/rejected; product pause; eligible request and product selection.                          |
| Buyer          | Feature-specific text/voice entry; catalog results with photo; ambiguous product; variant confirmation; no catalog match; draft review; no registered merchant; Prix du Jour quotes/empty; Buying Plan creation and similar plan; Offering Plan details; factual proposals. |

## 15.1 Minimum regression suite

| **Test ID** | **Expected outcome**                                                                                                      |
|-------------|---------------------------------------------------------------------------------------------------------------------------|
| CAT-01      | Select electronics only → zero registrations; cannot access TV demand.                                                    |
| CAT-02      | Register 43″ Wi-Fi TV at branch A → eligible only for compatible requests in branch A zone.                               |
| CAT-03      | 32″ / unknown Wi-Fi / used-only vs new required → no access; direct ID and notification deep link denied.                 |
| CAT-04      | Missing-product pending → no public card photo, no demand access; approved exact identity + valid consent activates once. |
| CAT-05      | Two merchants select same variant → one official image/vector, two independent registrations.                             |
| CAT-06      | Price or stock edit → no re-embedding; unavailable branch removed from new demand.                                        |
| CAT-07      | Brand/pack change → distinct identity or new version; no false price comparison.                                          |
| CAT-08      | Plan created → official hero; merchant cannot override with unapproved photo; snapshot survives catalog edit.             |
| CAT-09      | Search in Trouve-moi ça → no plan recommendations; no AI comparison commentary in proposals.                              |
| CAT-10      | Retry duplicate batch/job, stale revision, archived product → no duplicate active records or stale vector overwrite.      |
| CAT-11      | Paid commitment exists → no catalog edit changes terms, price, product or payment state.                                  |

IMPLEMENTATION SPEC / 16

# Release decisions and review

The requirements below distinguish fixed founder decisions from engineering proposals.

## 16.1 Confirmed direction

- Founder prelists products and controls clean catalog photography in Founder Studio.

- Merchants choose shop categories/types and explicitly select products they actually sell, with an option to add missing products.

- Buyer searches display matching official catalog photos; collective plan cards inherit clean catalog images.

- Strict registered-product eligibility, no category-only fallback. Three separate AI modes; no cross-feature recommendations or AI editorial merchant comparison.

- Existing private offers, per-request zones, participant-specific collection zones and confirmed mobile-money commitments remain unchanged.

## 16.2 Proposed defaults requiring founder sign-off

| **Decision**                     | **Recommendation**                                                                                               |
|----------------------------------|------------------------------------------------------------------------------------------------------------------|
| Family / exact variant hierarchy | Approve generic saleable entries only with precise category attributes.                                          |
| Missing products                 | Founder review before activation; explicit conditional merchant consent on submission.                           |
| Buyer missing products           | Keep private draft until official identity approved; clean placeholder in draft only.                            |
| Photography                      | Square neutral background, derivatives, rights records, representative labels; actual-item proof where required. |
| Import / moderation              | Bulk CSV + asset manifest; dry run; review duplicates; audit all decisions.                                      |
| Pilot targets                    | Choose initial category depth by real merchant coverage; no exhaustive prelaunch catalog requirement.            |

## 16.3 Final release gates

All regression tests pass; zero unauthorized request access and unapproved public plan images in security tests. Validate representative-vs-exact photo labeling and catalog coverage with real merchants and buyers. Verify AI interpretation/matching and voice in Burkina Faso French, image rights, provider costs/retention, migration consistency and payment prerequisites. Verify branch/zone permissions at both reads and writes. Pilot with monitored submission backlog and unmatched requests.

Review performed: consistency check against the latest founder catalog direction and prior AI feature-isolation/payment rules. This is a standalone implementation addendum, not a code audit or repository modification. Endpoint names, schema details, retention settings, media dimensions and moderation defaults are engineering proposals. No production benchmarks or integration tests were executed.

