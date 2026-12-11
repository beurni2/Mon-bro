<!-- Markdown edition of the founder's Mon_Bro_AI_Shopping_Intelligence_Implementation_Spec_V1_1.docx (SHA-256 c3f974ea903318c4301f2e939df154c26135da7177fef003df02e670ed56bae4, listed in docs/reference/MANIFEST-ai-catalog-v1.sha256; the founder keeps the Word file), converted with pandoc 3.1.3 on 10 December 2026. Its words were checked against the PDF edition in docs/reference/ai-catalog-v1/, which is canonical (docs/reference/README.md). The only changes: the code samples became code blocks and the one-cell callout boxes became quotes. Cite it as "ai §7.2" (its numbered subsections), by requirement ("AI-04"), or by the PDF's page ("ai p8"). -->

PRODUCT IMPLEMENTATION SPECIFICATION / V1.1

Mon Bro

# AI Shopping Intelligence

December 10, 2026 • Burkina Faso • Buyer app / Espace Pro / Founder Studio

Structured guidance. Verified products. Three independent shopping experiences. One shared intelligence infrastructure.

## Document status and authority

Catalog-aligned revision of the earlier AI Shopping Intelligence V1.0 specification. Read together with Founder-managed product catalog & AI integration V1.0 and the existing Mon Bro master build specification. The founder’s product-selection and feature-isolation requirements override any older conflicting proposal. No new marketplace feature is introduced.

> **AI interprets and clarifies. The backend validates, retrieves and calculates. Buyers and merchants make commercial decisions.**

## Contents

| **Page** | **Subject**                                |
|----------|--------------------------------------------|
| 2        | Principles & acceptance boundaries         |
| 3        | Architecture & model configuration         |
| 4        | Feature isolation & access policy          |
| 5        | Sessions & orchestration                   |
| 6        | Structured requirements & clarification    |
| 7        | Official catalog & semantic matching       |
| 8        | Trouve-moi ça                              |
| 9        | Le Prix du Jour                            |
| 10       | Les bons plans: discovery & Buying Plans   |
| 11       | Les bons plans: merchant offers & payments |
| 12       | Voice search & accessibility               |
| 13       | Prompts & response validation              |
| 14       | API contracts & idempotency                |
| 15       | Storage, jobs & notifications              |
| 16       | Cost, capacity & resilience                |
| 17       | Security & privacy                         |
| 18       | Founder Studio & operations                |
| 19       | Testing & release gates                    |
| 20       | Screen inventory & implementation roadmap  |

IMPLEMENTATION SPEC / 02

# Principles & acceptance boundaries

Confirmed product direction and the requirements that cannot be overridden by AI.

## 1.1 Required capabilities

| **ID** | **Requirement**                                                                                                                               |
|--------|-----------------------------------------------------------------------------------------------------------------------------------------------|
| AI-01  | Natural-language guidance for submitted text and voice searches. Understand stated needs; resolve meaningful ambiguity; show editable review. |
| AI-02  | Three strictly isolated feature scopes. Plans guidance starts only inside the explicitly entered Les bons plans experience.                   |
| AI-03  | Founder-controlled official product identity, approved photo and searchable attributes. Merchants select actual products per branch.          |
| AI-04  | Strict product registration and zone eligibility before merchants may see any buying request or Buying Plan opportunity.                      |
| AI-05  | One active language model, one embedding model, one cloud speech model; native speech where reliable.                                         |
| AI-06  | No customer AI credits or restrictive daily search quotas for legitimate use. Apply technical abuse controls and graceful fallback.           |
| AI-07  | Explicit review before publishing, joining or authorizing transactions. No autonomous commercial actions.                                     |
| AI-08  | Uniform factual proposal cards. No “Ce qu’il faut savoir”, AI editorial summary, preferred merchant or subjective brand ranking.              |

## 1.2 Non-goals

No unrestricted chatbot, universal cross-feature AI search, automatic cross-feature recommendations, Mon panier, basket optimization, price history, public general-purpose merchant listings, AI image recognition in V1, continuous voice conversation or generated spoken answers. Existing photo reference uploads may remain private input where supported.

## 1.3 Unchanged marketplace rules

Private offers and maximum buyer budget; default zones plus explicit per-request additions; plan participant-specific collection zones; free Buying Plan interest versus mandatory confirmed mobile-money-backed Offering Plan participation; existing collection, cancellation, refund, inventory and settlement rules. The AI never overrides them.

IMPLEMENTATION SPEC / 03

# Architecture & model configuration

Small specialized services, a shared official catalog and no duplicated production model roles.

## 2.1 Processing path

``` text
Text / voice → editable transcript → authorized feature session
→ intent extraction / validated interpretation cache
→ category schema + catalog candidate retrieval
→ clarify → buyer review → scoped matching / draft
→ explicit action in authoritative marketplace service
```

| **Service**                   | **Responsibility**                                                                                      |
|-------------------------------|---------------------------------------------------------------------------------------------------------|
| AI orchestrator               | Authenticate, set mode, manage session revisions, validate outputs and route permitted read operations. |
| Language inference            | Extract explicit needs, flag unknowns, select clarification or explanation keys.                        |
| Embedding retrieval           | One official searchable catalog vector per content version; separate plan index scopes.                 |
| Catalog / commercial services | Verify identity, attributes, branch registration, zones, quotes, plan eligibility and stock.            |
| Guidance renderer             | Native controls and approved templates; never render arbitrary model output.                            |
| Voice service                 | Native recognition capability checks, cloud transcription with consent and editable transcript.         |

## 2.2 Initial model candidates

| **Role**      | **Model / provider**                                                     |
|---------------|--------------------------------------------------------------------------|
| Language      | Granite 4.0 H Micro / Cloudflare Workers AI                              |
| Embedding     | EmbeddingGemma 2 / Cloudflare Workers AI; proposed 768 dimensions        |
| Cloud speech  | Whisper Large V3 Turbo / Cloudflare Workers AI                           |
| Native speech | Android SpeechRecognizer / Apple Speech, verified on-device support only |

One winner per role after evaluation. If a candidate fails, replace it rather than stack multiple production models. Backend-only credentials; provider adapters isolate the rest of the app from vendor changes. Start temperature 0–0.1, structured JSON, non-streaming, configurable output cap (initially 256 tokens). Compact state instead of full history.

Model identifiers, availability, dimensions, actual rates and structured-output support must be rechecked before deployment. Prior research references: developers.cloudflare.com/workers-ai/models/ and /platform/pricing/.

IMPLEMENTATION SPEC / 04

# Feature isolation & access policy

Backend authorization is the boundary; prompt instructions are a secondary defense.

| **Mode**                        | **Permitted read / draft operations**                                                              |
|---------------------------------|----------------------------------------------------------------------------------------------------|
| individual_search               | Catalog search, requirement clarification, eligible merchant match summary, private intent review. |
| daily_price_search              | Comparable catalog variants, valid price quotes, price inquiry review.                             |
| collective_plan_search          | Catalog requirements and active Buying / Offering Plans within plans window.                       |
| buying_plan_creation            | Clarify need, check similar Buying Plans, prepare reviewed draft.                                  |
| offering_plan_details           | Retrieve one authorized plan; explain factual fields using templates.                              |
| merchant_product_selection      | Browse published catalog, choose branch products; missing-product submission only if needed.       |
| merchant_private_offer          | Own eligible request and compatible registered products; prepare private offer.                    |
| merchant_daily_price            | Own registered comparable variants and price confirmation UI.                                      |
| merchant_buying_plan_response   | Eligible Buying Plan demand for own registered products and branch.                                |
| merchant_offering_plan_creation | Own registered product; clarify merchant-supplied campaign terms.                                  |

## 3.1 Enforcement

Each endpoint binds the permitted mode server-side, checks owner, actor role, merchant staff permissions, branch and entity access. Never accept client- or model-supplied mode as authority. The model receives only allowed context; individual searches cannot retrieve plan records. Mode-specific action allowlists, field schemas and scoped queries reject every unauthorized action. Read authorization applies to direct IDs, notifications, list, search and deep links.

> **Opening Les bons plans enables guidance but costs no inference. Only an explicit search, creation or clarification action inside that window activates it. No unsolicited plan matching from unrelated individual requests.**

## 3.2 Shared versus isolated

Share approved catalog, language and permanent zone preferences only. Keep drafts, current budget, temporary zones and clarification history isolated by feature. Do not transfer purchasing intent between features. Shared embeddings do not imply shared commercial data access.

IMPLEMENTATION SPEC / 05

# Sessions & orchestration

Independent state machines; safe retries and no stale guidance on screen switches.

## 4.1 Session state

``` text
CREATED → UNDERSTANDING → AWAITING_CLARIFICATION
→ READY_FOR_REVIEW → RETRIEVING_MATCHES → COMPLETED
Alternate: DISCARDED / EXPIRED / FAILED
Commercial publication is a separate explicit operation.
```

The server binds each session to owner, scope, mode, actor, optional branch and entity, schema/prompt version, state version, timestamps and expiry. Preserve separate unfinished drafts; resume only in their original feature. Frontend tags requests with session ID, version and screen instance; discard responses after navigation or cancellation.

## 4.2 Guidance orchestration

``` text
authorize(session, actor, endpoint)
checkVersionAndReserveMessageId()
if structuredSelection: applyValidatedFieldDirectly()
else: interpret(cacheKey, compactState, userText)
validateSchemaAndMode(); validateCatalogIds()
mergeAllowedPatch(); preserveConfirmedFields()
chooseNextQuestionOrReview(); persistRevision()
return approvedUIComponentAndCanonicalState()
```

| **Condition**                     | **Behavior**                                                                                 |
|-----------------------------------|----------------------------------------------------------------------------------------------|
| New natural-language request      | Interpret on submission, not on every keystroke. Reuse safe validated cache when equivalent. |
| Structured answer                 | Validate option and field directly; no model call just to interpret a tap.                   |
| Changed requirement               | Invalidate dependent candidates and earlier review. Recompute matching only as needed.       |
| Ambiguous / conflicting input     | Ask a targeted question. Never overwrite confirmed values silently.                          |
| Provider invalid output           | At most one controlled repair with same model; then offer manual form.                       |
| Duplicate message / stale version | Replay recorded result or reject stale write; no double inference where safely avoidable.    |

## 4.3 Confirmation boundary

Publishing uses the existing feature endpoint with the exact reviewed draft revision and idempotency key. Server revalidates current eligibility, product version and business rules. AI endpoints cannot publish, join, reserve, charge, refund or settle.

IMPLEMENTATION SPEC / 06

# Structured requirements & clarification

Canonical attributes, explicit uncertainty and compact native guidance.

## 5.1 Shared contract (illustrative TypeScript)

``` text
type Source = "explicit" | "confirmed" | "inferred" | "default";
type Requirement = { attributeId: string; value: unknown;
unit?: string; importance: "required" | "preferred" | "unknown";
source: Source; confirmationRequired: boolean };
type Requirements = { categoryId: string | null;
catalogProductId: string | null; catalogVersionId: string | null;
condition: "new" | "used" | "either" | "unspecified";
quantity: number | null; attributes: Requirement[];
maximumFcfa: number | null; desiredFcfa: number | null;
acceptedZoneIds: string[]; unresolvedFieldIds: string[];
status: "incomplete" | "review" | "confirmed" };
```

Use actual approved IDs, normalized units and integer FCFA values. Budget ceilings and desired prices are different fields. Explicit mandatory requirements are never silently relaxed. AI-inferred values stay unconfirmed; absent data is unknown. The server owns zone selections and defaults; the model cannot modify them.

## 5.2 Clarification priority

| **Missing field**             | **Behavior**                                                                          |
|-------------------------------|---------------------------------------------------------------------------------------|
| Critical / contradictory      | Ask one focused question before review. E.g., “portable” → phone or laptop.           |
| Optional preference           | Allow “Je ne sais pas” or skip. Do not turn uncertainty into a mandatory filter.      |
| Already answered / irrelevant | Do not ask again. Reuse confirmed state.                                              |
| Product variant ambiguity     | Show actual catalog choices with approved photos; ask only discriminating attributes. |
| No model confidence           | Offer editable manual field or catalog search; do not invent a candidate.             |

Category schemas are founder-versioned: TV size/connectivity/resolution; phone model/storage/condition; refrigerator capacity/power; solar component ratings; rice variety/grade/weight; oil type/brand/volume; cement grade/bag weight. Backend derives valid option IDs and renders approved French question templates.

Example: “ventilo qui marche pendant les coupures” means outage operation is required; battery is a potential solution, not an assumed requirement.

IMPLEMENTATION SPEC / 07

# Official catalog & semantic matching

Catalog identity precedes commercial matching; categories never grant request access.

## 6.1 Shared product intelligence

Founder publishes generic families and exact saleable variants, including approved images, normalized attributes, aliases, shop-type associations and versioned identity. A branch explicitly selects a compatible exact variant or founder-approved sufficiently precise generic saleable entry. No default registration from shop type. Missing submissions are private/pending until approved; follow the companion catalog specification’s proposed review/consent policy.

## 6.2 Retrieval sequence

``` text
Confirmed query → exact identifiers / aliases / lexical search
→ semantic candidates (catalog embeddings) → deduplicate
→ validate required attributes and confirmed identity
→ feature-scoped commercial join → authorized results
```

Generate a vector once per approved searchable catalog content version. Reuse vectors and images across all merchant registrations. Query embedding may be reused for identical approved interpretation. Price, quantity, branch and availability changes do not regenerate vectors. Plan requirements may have separate embeddings for discovery inside Les bons plans.

| **Compatibility**     | **Handling**                                                                                                                            |
|-----------------------|-----------------------------------------------------------------------------------------------------------------------------------------|
| Compatible            | All mandatory product requirements verified; branch registration and feature rules satisfied.                                           |
| Requires confirmation | Show uncertain catalog candidates to buyer for clarification only. Unverified mandatory merchant attributes do not grant demand access. |
| Incompatible          | Exclude conflicting condition, model, attributes, zone, status or mandatory commercial terms.                                           |

## 6.3 Retrieval correctness

Apply exact/mandatory filters before or during retrieval and revalidate final candidates. Use full-text search, approved aliases and pgvector cosine retrieval, with thresholds calibrated on actual queries. Do not expose arbitrary similarity percentages. A registered product is not a current quote or stock guarantee. Unknown stock can require merchant confirmation before offer; explicitly unavailable registrations are excluded from new demand as specified in the catalog addendum.

> **No category-only/manual fallback. No request visibility on the basis of pending, unregistered or incompatible products. Authorization is repeated on every merchant access and offer submission.**

IMPLEMENTATION SPEC / 08

# Trouve-moi ça

Individual searches, private requests and verified branch-level product registration.

## 7.1 Buyer flow

Home search entry belongs to Trouve-moi ça. Buyer types or speaks, reviews the transcript, confirms a catalog product/family using its approved photo, clarifies required specifications and reviews the draft. Show the permanent zones by default; allow explicit temporary additions. The request stores its own zone snapshot. Keep the buyer’s maximum budget private. Publish only after confirmation; preserve existing 7-day lifecycle and private offer rules.

## 7.2 Merchant flow

Match a published request against compatible active branch registrations, mandatory verified product attributes, condition, branch zone and merchant status. Notification and request detail use the same authorization function. Merchant sees only own matched products, relevant requirements and permitted buyer context, never private maximum budget or competing offers. Select registered product, confirm actual stock, price, warranty and offer terms; submit through existing private offer endpoint.

| **Scenario**                           | **Expected outcome**                                                                                           |
|----------------------------------------|----------------------------------------------------------------------------------------------------------------|
| Smart TV 43″, Wi-Fi, new               | Eligible branch registered exact compatible model; merchant must confirm offer availability.                   |
| Electronics only / 32″ / Wi-Fi unknown | No access or notification. No direct-ID bypass.                                                                |
| Compatible product outside zones       | No access unless buyer explicitly expands request coverage.                                                    |
| No registered eligible product         | Explain no eligible merchant found; allow editing, zone expansion or save draft. No broad category broadcast.  |
| Product not in catalog                 | Allow structured missing-product suggestion and private draft; proposed approval workflow in catalog addendum. |
| Buyer asks for group buying            | Stay in selected feature. No automatic plan discovery or redirection.                                          |

## 7.3 UI copy and result rules

“Vérifie ta recherche” shows official image, product, required attributes, condition, budget, quantity and zones. “Ton budget reste privé.” Merchant count must represent real eligible branches or clearly labeled potentially matching catalog coverage; never claim stock or price is confirmed unless it is. “Aucun produit correspondant n’a encore été trouvé dans tes zones.”

Private offer comparison remains factual and buyer-controlled. Actual-item evidence is separate from approved catalog photos, especially for used items.

IMPLEMENTATION SPEC / 09

# Le Prix du Jour

Identify equivalent products and display recently confirmed merchant prices.

## 8.1 Buyer flow

Explicitly enter Le Prix du Jour. Search through text or voice; AI identifies standardized product variants and asks only material distinctions such as brand, grade, weight or volume. Show official photo and exact comparable identity. Buyer confirms the product and zones; backend retrieves valid quotes within the relevant freshness window (existing 24-hour rule).

| **Comparison rule**          | **Example**                                                                             |
|------------------------------|-----------------------------------------------------------------------------------------|
| Same approved comparison key | Same brand, grade, packaging and product variant → comparable current quotes.           |
| Different product identity   | Different brand/grade/pack size → separate entries. No implied equivalence.             |
| Unknown current price        | Do not invent estimate; show no valid recent quote.                                     |
| Unavailable / expired quote  | Exclude from active comparison; existing historical transaction obligations unaffected. |
| Negotiated private offer     | Never convert automatically to a public current-price quote.                            |

## 8.2 Price inquiry

If no valid quote exists for a published comparable product, offer Demander le prix. Notify only eligible registered branches. Consolidate repeated equivalent inquiries according to existing rules. A merchant confirms a public current price using the same standardized identity, timestamp and availability. No collective plan or individual buying-intent suggestion.

## 8.3 Merchant management

Espace Pro price confirmation uses Mes produits and approved daily-price eligibility. Merchant may confirm prior prices in bulk, change price or mark unavailable. Structured selection and arithmetic require no inference. AI can interpret a text/voice lookup within this workflow but cannot publish an unconfirmed price.

> **The official catalog standardizes identity. The valid merchant quote is the sole source of current price; display “lowest displayed price” rather than claiming a nationwide lowest price.**

IMPLEMENTATION SPEC / 10

# Les bons plans: discovery & Buying Plans

Guidance available only after deliberate entry into the dedicated plans experience.

## 9.1 Search and creation

Entering the plans window loads ordinary lists without a language call. Text/voice search interprets collective purchasing needs and retrieves only eligible plans. Creating a Buying Plan starts its own draft. Select official product or family, clarify specifications, condition, quantity, desired price and collection zones. Desired price is a target, not a guarantee; optional strict maximum remains private. Use the approved official or representative photo.

``` text
DRAFT → REQUIREMENTS → CLARIFICATION → REVIEW
→ CHECK SIMILAR BUYING PLANS → EXISTING OPTIONS / NEW DRAFT
→ EXPLICIT CONFIRMATION → EXISTING PUBLISH ENDPOINT
```

## 9.2 Similar plans and joining

Check active compatible plans for mandatory product conflicts, condition, accepted geographic coverage, expiry and existing membership. Show compatible existing options, differences as facts and the option to create a new plan. Never merge plans, join or modify requirements automatically. A Buying Plan membership is interest only; no funds until accepting a concrete Offering Plan. Each participant confirms their own accepted collection zones.

## 9.3 Merchant opportunity eligibility

Only a compatible registered product at an authorized branch grants access. Count unique active, uncommitted interested participants whose accepted zones include that branch. Exclude withdrawn, expired and already financially committed purchasing needs; pending payment holds must prevent double acceptance according to the authoritative commitment policy.

| **Illustrative demand**  | **Count** |
|--------------------------|-----------|
| Unique interested buyers | 47        |
| Gounghin                 | 38        |
| Pissy                    | 32        |
| Patte d’Oie              | 26        |
| Ouaga 2000               | 19        |

Counts overlap; do not sum them. Recompute from membership/commitment records, never generative AI. Do not silently aggregate unrelated Trouve-moi ça searches into collective demand.

IMPLEMENTATION SPEC / 11

# Les bons plans: merchant offers & payments

Commercial terms are entered by merchants and calculated by authoritative services.

## 10.1 Offering Plan creation

Merchant enters plan creation or selects an eligible Buying Plan opportunity. Choose a registered saleable product/variant at the branch. Use approved catalog image and immutable agreed product identity. Guide the merchant through allocated quantity, maximum price, minimum paid participation, ordered decreasing price tiers, upfront payment, closing deadline, pickup and cancellation/refund terms. AI extracts merchant-stated terms and flags missing fields; it never invents binding prices.

| **Validation**        | **Backend authority**                                                                            |
|-----------------------|--------------------------------------------------------------------------------------------------|
| Quantity / thresholds | Positive integer; minimum ≤ allocated capacity; increasing thresholds within capacity.           |
| Prices                | Positive, decreasing tiers; maximum ≥ every tier; fixed published terms.                         |
| Deposit mode          | Positive deposit ≤ lowest possible price; credit deposit toward final balance.                   |
| Full prepayment mode  | Collect disclosed maximum as required; refund difference under existing rules.                   |
| Deadline / inventory  | Valid closing time and authorized branch allocation; no oversell.                                |
| Payments              | Only verified confirmed payments count. Pending/failed/duplicate/refunded payments do not count. |

## 10.2 Factual buyer presentation

Uniform cards display exact product/photo, merchant/zone, maximum, provisional, lowest possible price, required upfront payment, warranty, closing/collection terms. Buyer-controlled sorting; neutral default (receipt order proposed). No “Ce qu’il faut savoir”, ranking or interpretive comparison. Label prices as conditional until close; enforce strict maximum budget against maximum payable amount, not best tier.

## 10.3 Plan-specific guidance

A question inside the plan can map to approved factual explanation keys for maximum, provisional price, deposit, balance, deadline and refund conditions. Use actual stored terms; never generative calculation. Example: 24/30 confirmed payments, provisional 12,000 F, maximum 15,000 F, 3,000 F deposit → estimated balance 9,000 F, maximum balance 12,000 F. If minimum fails, follow the applicable refund rules. Explicit checkout and mobile-money authorization remain mandatory.

> **Payment, refund, tier calculation, final pricing, stock holds and settlement remain outside AI permissions. Product/terms snapshots cannot be silently changed by catalog edits.**

IMPLEMENTATION SPEC / 12

# Voice search & accessibility

Short recordings, editable transcription and local-first recognition when reliable.

## 11.1 Recognition flow

``` text
Tap microphone → permission → verify local language support
→ native on-device recognition OR consented cloud recording
→ editable transcript → explicit Continue
→ current feature session (never a universal voice assistant)
```

| **Platform** | **Implementation**                                                                                                                                                                                                                     |
|--------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Android      | Check SpeechRecognizer.isOnDeviceRecognitionAvailable; use createOnDeviceSpeechRecognizer where supported; verify language/model availability. Register callbacks, cancel and destroy on disposal. Ordinary recognition may be remote. |
| iOS          | Check SFSpeechRecognizer.supportsOnDeviceRecognition; set requiresOnDeviceRecognition when local-only; handle permission, availability and interruption.                                                                               |
| Cloud        | Single Whisper Turbo model via backend; French transcription, not translation. Consent before upload; validate format/size/duration; temporary audio cleanup. If native attempt has no reusable recording, ask to record again.        |
| Fallback     | If microphone denied, noisy, unsupported or offline, provide text and structured catalog controls; do not guess.                                                                                                                       |

## 11.2 UI states and critical values

Ready → recording → processing → editable transcript → review → continue. Include denial, interrupted recording, unclear speech, consent, failure and retry states. Typical 5–20 seconds; proposed maximum 30 seconds per recording, not daily quota. Confirm price, quantity, units, brand and reference values in the editable summary. Never silently convert ambiguous speech into a critical filter.

French first, including Burkina Faso accents and informal speech. Mooré, Dioula, Fulfulde and code-switching remain research/evaluation topics until accuracy is validated. Voice search is speech-to-text only. Do not bundle large speech or language models by default on low-cost devices.

Platform references: developer.android.com/reference/android/speech/SpeechRecognizer; developer.apple.com/documentation/speech/sfspeechrecognizer. Validate OS/device capability in the pilot.

IMPLEMENTATION SPEC / 13

# Prompts & response validation

Versioned mode instructions; render only approved, validated native components.

## 12.1 Shared prompt template

``` text
You are Mon Bro’s structured shopping interpreter.
Use only the server-provided mode and approved schema.
Extract explicit needs; mark uncertain values unknown.
Preserve confirmed requirements; ask only material questions.
Do not invent products, merchant terms, prices or stock.
Do not recommend another feature, merchant or brand.
No publishing, joining, reservation or payment authority.
Return only the approved structured response. French UI keys.
```

Mode supplement: individual search = prepare individual intent only; daily price = select comparable variant only; collective search = search plans only; Buying Plan creation = clarify and draft only; Offering Plan details = map question to factual explanation; merchant modes = own authorized products/terms only. No free-form comparison output.

## 12.2 Response contract (illustrative)

``` text
{ "schemaVersion": 1,
"requirementPatch": { "categoryId": "television",
"attributes": [{ "attributeId": "screen_size",
"value": 43, "unit": "inch", "importance": "required",
"source": "explicit", "confirmationRequired": false }],
"maximumFcfa": 150000 },
"nextAction": "clarify",
"clarification": { "fieldId": "condition",
"questionKey": "ask_product_condition",
"optionIds": ["new", "used", "either"] },
"unresolvedFieldIds": ["condition"] }
```

Allowed next actions: clarify, review_requirements, retrieve_matches, explain_field, manual_input_required; each mode has a narrower allowlist. Patches are proposals; validate against category and mode schemas, enum/ID existence, type/range, source and revision. Reject unknown actions and unapproved fields. Never render unvalidated question text, external links or model-generated commercial prose. Backend constructs final UI response.

Track model ID/revision, prompt version, response schema, category schema, locale and mode. Invalid output: one controlled repair attempt, then manual fallback.

IMPLEMENTATION SPEC / 14

# API contracts & idempotency

Suggested routes; adapt to existing repository conventions rather than duplicate services.

| **Endpoint (POST unless noted)**       | **Purpose**                                             |
|----------------------------------------|---------------------------------------------------------|
| /v1/trouve-moi-ca/ai/sessions          | Create individual search session.                       |
| /v1/prix-du-jour/ai/sessions           | Create standardized price-search session.               |
| /v1/bons-plans/ai/sessions             | Create collective search session.                       |
| /v1/buying-plans/ai/drafts             | Create assisted Buying Plan draft.                      |
| /v1/offering-plans/:id/ai/questions    | Authorized factual plan clarification.                  |
| /v1/pro/branches/:id/products:batch    | Explicit catalog selection; no AI necessary.            |
| /v1/catalog/submissions                | Submit missing product; private evidence.               |
| /v1/pro/offering-plans/ai/drafts       | Merchant campaign draft.                                |
| /v1/ai/sessions/:id/messages           | Text input; mode fixed by session and authorized route. |
| /v1/ai/sessions/:id/transcription      | Consent-based audio transcription for existing session. |
| PATCH /v1/ai/sessions/:id/requirements | Validated explicit structured selections.               |
| DELETE /v1/ai/sessions/:id             | Discard own session.                                    |

## 13.1 Message and response envelope

``` text
Request: { messageId, expectedSessionVersion, input: {type, text} }
Response: { sessionId, sessionVersion, status, requirements,
ui: { component, questionKey?, optionIds?, confirmationRequired } }
```

Use client-generated message ID unique within session; atomically reserve processing, persist response or failure, reconcile retries. Do not promise exactly-once provider billing on ambiguous external timeouts. Reject stale versions; prevent an old response from replacing a later explicit selection. Creation and checkout use existing transaction endpoints and separate idempotency keys.

Errors: AI_UNAVAILABLE, AI_INVALID_RESPONSE, SESSION_EXPIRED, SESSION_VERSION_CONFLICT, INVALID_MODE_ACTION, NO_MATCHES, AUDIO_UNCLEAR, AUDIO_TOO_LONG, RATE_LIMITED. Return safe user-facing recovery without leaking hidden records.

IMPLEMENTATION SPEC / 15

# Storage, jobs & notifications

Reuse catalog schema and business entities; no duplicate financial truth.

| **Entity**                            | **Minimum fields / constraints**                                                                                                  |
|---------------------------------------|-----------------------------------------------------------------------------------------------------------------------------------|
| ai_sessions                           | id, owner, role, mode, feature, branch/entity IDs, version, requirements JSON, resolved fields, status, expiry; ownership checks. |
| ai_messages / clarification_events    | session, message ID, revision, state, sanitized response, resolved fields; unique message key.                                    |
| ai_interpretation_cache               | scoped cache key, validated payload, versions, expiry; no sensitive shared cache.                                                 |
| ai_prompt_versions / usage_events     | mode, version, model, schema, token/audio counts, latency, cost, status.                                                          |
| catalog_products / versions / media   | Reuse companion catalog schema; approved image, version, attributes, search hash.                                                 |
| branch_products / product_submissions | Explicit branch/product/condition link; pending review, consent and status; no category access.                                   |
| catalog_embeddings                    | model, searchable hash, version, vector; retrieve current approved version only.                                                  |
| plan_embeddings / indexing_jobs       | Feature-scoped plan requirement versions; unique outbox/job key; bounded retry.                                                   |
| quality_events / audit                | Corrections, policy failures, anonymized quality measures, actor/time/operation.                                                  |

## 14.1 Event-driven indexing

Catalog publish or searchable update enqueues an idempotent embedding job; compare current version before commit. Price, stock and branch changes refresh eligibility without re-embedding. Deactivation/archival immediately excludes new demand; old snapshots remain. Use exact lookup while indexing is pending. Buying Plan publication matches eligible registered products; Offering Plan publication indexes collective discovery. Membership/payment updates recalculate counts without inference.

## 14.2 Notification rules

Allow eligible merchant demand notifications, actual private responses, and existing opted-in plan/price transactional updates. Reauthorize when opening notification and before responding. No cross-feature AI notifications or unrelated search-driven plan suggestions. Do not expose hidden request details in push previews after eligibility changes.

IMPLEMENTATION SPEC / 16

# Cost, capacity & resilience

Cost estimates are planning scenarios, not verified invoices or restrictive customer limits.

## 15.1 Optimization policy

Reuse approved catalog vectors; no inference for product selection, structured answers, browsing, sorting, stock/price changes, membership updates, payments or arithmetic. Compact instructions and state; validated exact-context cache, keyed by mode, normalized input, confirmed requirements, locale, model, prompt/schema and category version. Keep private data user-scoped; never reuse approximate semantic matches as exact intent. Always refresh authoritative offers and availability.

## 15.2 Illustrative inference budget

Prior planning rates (USD): Granite input \$0.017 / million tokens, output \$0.112 / million; embedding \$0.0017 / million input tokens; cloud Whisper \$0.000513 / minute. Verify current rates, billing minimums and token accounting before launch. Example assumes 30 searches/user/month; 1.3 calls/search, 200 input + 40 output tokens/call, 100 embedding tokens/search, 30% voice, 10 s clip, 80% native voice, no cache savings.

| **Monthly active users** | **Search inference only** |
|--------------------------|---------------------------|
| 1,000                    | \$0.47                    |
| 5,000                    | \$2.33                    |
| 10,000                   | \$4.66                    |
| 50,000                   | \$23.32                   |
| 100,000                  | \$46.63                   |
| 500,000                  | \$233.16                  |
| 1,000,000                | \$466.32                  |

Formula: searches × \[calls × (input × rate_in + output × rate_out)/1M × (1 − safe reuse) + embedding_tokens × rate_embed/1M + voice_fraction × cloud_fraction × seconds/60 × audio_rate\]. At 100,000 users, compact scenario ≈ \$46.63; larger 800/150-token prompts and all-cloud voice ≈ \$196.02. Excludes provider fixed fees/free allowances, retries, plan/merchant work, DB, storage and other hosting. Neither compact tokens nor native voice coverage is proven.

## 15.3 Resilience

Set cost alerts at 50/80/100% of chosen budget; monitor anomaly, concurrency and queue depth. Rate-limit abuse, not legitimate daily search use. On outage or emergency budget protection, retain manual forms, catalog keyword search, conventional plan filtering and all normal transaction services. Show clear recovery copy. No repeated retry loops.

IMPLEMENTATION SPEC / 17

# Security & privacy

Least privilege, untrusted content isolation and protected commercial operations.

| **Risk**                       | **Required control**                                                                                                                      |
|--------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------|
| Cross-feature leakage          | Server-authorized scope; scoped retrieval; mode allowlist; reject unauthorized action; no transfer of sessions.                           |
| Merchant access spam           | Verified active compatible branch product on every list/detail/notification/response; deny pending/unregistered products.                 |
| Prompt injection               | Treat user and merchant descriptions as untrusted data; no arbitrary tool execution, instructions from records or unrestricted DB access. |
| Private budget and offers      | Buyer ceiling only in buyer-side context; competing offers never disclosed to merchants.                                                  |
| Payments / stock / publication | AI service has no mutation permissions; separate authoritative transaction endpoints and explicit confirmations.                          |
| PII / secrets                  | No payment PINs, credentials, phone numbers or identity documents in model context. Backend-only provider keys.                           |
| Audio privacy                  | Native audio remains local only when actual offline support is verified; explicit cloud disclosure/consent and temporary storage.         |
| Cache / logs                   | Minimize raw input; sanitized metrics; private cache scoped to user/session; enforce retention and access controls.                       |
| Catalog imagery                | Approved licensed assets only; private reference photos separate; remove metadata; never conceal used-item condition.                     |

## 16.1 Retention and provider terms

Proposed cloud-audio cleanup after successful processing and maximum 24-hour failure cleanup. Transcripts retained only for relevant draft/request lifecycle. Provider-side retention, processing location, contract, security and applicable privacy obligations must be reviewed before launch. Deleting a local copy is not proof of provider deletion. Use consented or anonymized evaluation samples.

## 16.2 Abuse and audit

Authenticate every session, enforce role and branch membership, limit input length/audio duration and concurrent jobs, audit policy rejects and administrative changes. Never allow prompt editor or support staff to bypass hard-coded feature, eligibility or payment policies.

IMPLEMENTATION SPEC / 18

# Founder Studio & operations

Improve quality and catalog coverage without expanding the buyer-facing feature set.

| **Admin module**          | **Required functions**                                                                                                      |
|---------------------------|-----------------------------------------------------------------------------------------------------------------------------|
| Official catalog          | Categories, shop types, product families/variants, normalized attributes, aliases, approved photos and bulk import.         |
| Missing-product queue     | Review, request info, merge or approve; verify identity/rights; activate branch selection only with valid explicit consent. |
| AI overview               | Requests, cost, tokens, transcription minutes, cache hits, native recognition success, latency and error rates by mode.     |
| Model / prompt management | One approved active model per role; versioned prompts; evaluate before switching; rollback; no hard-policy override.        |
| Vocabulary                | Approve local terms, synonyms and ambiguous phrases. E.g., ventilo/frigo; portable must be clarified.                       |
| Indexing operations       | Track pending/failed/stale jobs; retries, reindex progress; remove superseded versions from retrieval.                      |
| Quality / policy          | User corrections, unresolved categories, unauthorized actions, consented regression samples.                                |
| Unmet catalog demand      | Privacy-preserving aggregated missing searches; no disclosure of private requests to unauthorized merchants.                |
| Cost / feature controls   | Budget alerts, kill switches per inference workflow, manual fallback; permissions and audit.                                |

## 17.1 Proposed performance targets

| **Metric**                                   | **Initial target (not measured)** |
|----------------------------------------------|-----------------------------------|
| Native clarification / cached interpretation | \<150 ms / \<300 ms               |
| Fresh language interpretation / retrieval    | P95 \<3 s / \<1 s                 |
| Short cloud transcription after upload       | P95 \<5 s                         |
| Initial end-to-end text guidance             | P95 \<5 s                         |
| Catalog indexing after approval              | P95 within 60 s                   |

Measure on affordable Android devices and local mobile networks. Compress approved thumbnails/audio appropriately, paginate, avoid inference on keystrokes and preserve drafts on interruption. Standard financial and price calculations incur no AI latency.

IMPLEMENTATION SPEC / 19

# Testing & release gates

Model quality is tested; policy boundaries are enforced independently of model quality.

## 18.1 Evaluation dataset

Proposed 1,000 labeled French cases: ordinary search 150; local vocabulary 150; ambiguities 150; numerical specs 100; Buying Plans 100; missing-product/merchant registration 100; Offering Plans 75; standardized price variants 75; adversarial isolation 100. Separate consented local voice corpus across accents, devices, noise and critical numeric values. Test against actual catalog and branch registrations.

| **Acceptance target**                                                           | **Proposed gate**                              |
|---------------------------------------------------------------------------------|------------------------------------------------|
| Budget / mandatory requirement extraction                                       | ≥99% each                                      |
| Product category / material ambiguity detection                                 | ≥97% / ≥95%                                    |
| Compatible candidate recall@5 where one exists                                  | ≥95%                                           |
| Critical spoken values / valid structured outputs                               | ≥98% / ≥99%                                    |
| Unauthorized actions, fabricated prices, merchant commentary, ineligible access | Zero rendered/executed; deterministic controls |

## 18.2 Regression suite

- Same TV query in three features returns only scoped results; navigation during inference cannot leak response.

- Category-only, wrong zone, pending product, missing Wi-Fi or wrong condition denied on direct ID and notification access.

- Two branches choose same product: one image/vector, independent eligibility; stock and price edits do not reindex.

- Voice misread, negation, conflicting budget, unknown specs and duplicate message recover without fabrication.

- Similar plans offered but not joined; overlapping zones counted uniquely; pending and confirmed payments prevent duplicate commitments.

- No “Ce qu’il faut savoir” or recommendation badge; exact financial terms and catalog snapshots survive changes.

- Provider outage, malformed JSON, malicious product text, stale jobs and session revisions handled safely.

Acceptance metrics are targets, not measured results. Test invalid authorization directly at service/API level, not only through the UI.

IMPLEMENTATION SPEC / 20

# Screen inventory & rollout

Implementation sequence and launch decisions; reuse existing Mon Bro screens and design tokens.

| **Surface**    | **Required state coverage**                                                                                                                                                                                                                                                                                                          |
|----------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| Buyer          | Feature-specific entry, text/voice composer, processing, ambiguity/attribute clarification, catalog photo choices, review, no catalog match, no eligible merchant, manual fallback; current-price variants/results/empty/inquiry; plans search/creation/similar plans/zones/factual proposals/term clarification; resume and errors. |
| Espace Pro     | Shop type/branch selection, catalog browse/filter, exact variant/condition, batch review, Mes produits, missing-item submission and review status, eligible request and matched product, offer review, daily price selection, Buying Plan opportunity, zone demand, Offering Plan draft/validation/review.                           |
| Voice shared   | Permission, local availability, consent, recording, processing, editable transcript, unclear/error, retry/type fallback.                                                                                                                                                                                                             |
| Founder Studio | Catalog editor/photos/imports/queue, schemas/vocabulary, usage/cost, model and prompt versions, indexes, policy events, quality datasets, evaluation, feature controls.                                                                                                                                                              |

## 19.1 Build order

1\. Authorization, sessions, schemas, provider adapters and telemetry. 2. Founder catalog and branch registration, missing-product review and image approval. 3. Hybrid retrieval and strict request access. 4. Trouve-moi ça guidance and merchant response. 5. Native/cloud voice. 6. Prix du Jour. 7. Les bons plans with isolated guidance and financial domain integration. 8. Founder Studio optimization and controlled pilot. Start security, spending telemetry and payment-partner feasibility from day one.

## 19.2 Open decisions and launch gates

Validate the single selected model per role, real token usage, native voice coverage and French accuracy; verify provider rates, privacy and audio billing. Reconcile API names, table names, prompt schemas and existing code. Confirm proposed generic/variant policy, missing-product review and draft behavior with founder. Confirm authorized mobile-money partner and financial flows independently of AI.

> **Release only after strict product-based eligibility, feature isolation, approved public photography, factual proposal presentation, explicit commercial confirmation, manual fallback, security tests and cost monitoring pass.**

This specification is a document-level implementation plan; no repository modification, deployment, live benchmark or production test has been performed.

