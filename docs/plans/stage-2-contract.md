# Stage 2, api slice 2: the contract

Part 1 on branch `api/st2-contract`, from `main` at `d081633`, merged as PR #90 (`2370df8`). Part 2 on `api/st2-contract-demand`, from `main` at `2370df8`, merged as PR #92 (`dbbef68`). Part 3 on `api/st2-contract-counter`, from `main` at `dbbef68`, merged as PR #95 (`cc55efd`). Part 4 on `api/st2-contract-support`, from `main` at `cc55efd`. Lane: api. `docs/plans/stage-2-api.md` section 3; the index `docs/plans/stage-2.md`. The founder said to start Stage 2 on 11 December 2026 at 02:13 UTC, in the api thread.

## Goal

Every Stage 2 operation goes into the contract with the mock's examples before any route, so the app and web lanes build on the mock at once, as Stage 1's contract slice did (`docs/plans/stage-1-contract.md`).

No new dependency. TypeBox 1.4.8 and Prism 5.16.0, as `packages/contracts/package.json` pins them.

## Four PRs, the catalog first

`docs/plans/stage-2-api.md` puts about 90 operations in one PR, to be split if its review asks (R5). This slice splits from the start, so that each review reads one subject and each part reaches the other lanes as soon as it merges. The order is the slices' own: cat §14.3's catalog first (slices 2b to 2d, the web lane's slices 2 and 3, the app lane's Mes produits), then demand (slices 3 and 4), then the counter (slices 5 to 7), then support and Studio (slice 8).
- **Part 1 (`api/st2-contract`, PR #90, merged): the catalog.** Studio's catalog and photographs (S02; served by slices 2b and 2p), the catalog's public reads, and Mes produits (M07; slice 2c): 33 operations.
- **Part 2 (`api/st2-contract-demand`, PR #92, merged): demand.** Requests, Demandes, offers, matches, threads and the buyer's uploads (slices 3 and 4): 26 operations (24, and two its review asked for).
- **Part 3 (`api/st2-contract-counter`, PR #95, merged): the counter.** Reservations, the pickup code, the branch's reservations and purchases, the handover, the buyer's purchases, reviews, Espace Pro's dashboard and the public storefront (slices 5 to 7): 20 operations, and the app lane's three asks for Mes produits (below).
- **Part 4 (`api/st2-contract-support`, this branch): support and Studio.** The buyer's support cases, Studio's S04 (accounts, cases) and S05 (reported requests), and the review and message reports Studio decides (slice 8): 24 operations, with `StudioOverview`'s new queues in slice 8's own commit (the rule below). Part 2's first draft held parts 3 and 4; at about 60 operations its review would read two subjects again, so the counter split off first. The counter and Studio then split again, the "Support and Studio" cut R5 foresaw: the counter is the app lane's next need (B22 to B24, M04, M12, M16, M17), Studio's queues the web lane's later one, and each review reads one subject.

### What waits for the slice that serves it

Stage 1's contract slice kept one rule: an operation the API already serves changes only in the slice that serves the change, so `dev` keeps matching the contract. Three things follow from it:
- **Submissions v2 and buyers' suggestions** (FQ54, FQ55) go into the contract in slice 2d's own first commit. They change `proposeVariant`'s body (the condition and the consent), `decideCatalogProposal`'s outcomes (`request_information`) and `CatalogProposalStatus`. A body field the API ignored would let the app believe a consent was recorded. Studio's queue reads both kinds, so both go together.
- **New upload purposes** go into `UploadPurpose` with the slice that stores them. The database's check on `app.upload.purpose` refuses any value it doesn't know, so slice 4 adds the shop's `offer_photo`. The buyer's `request_photo` and `case_evidence` are part 2's own operations, since a buyer has no merchant.
- **`StudioOverview`'s new queues** come with the slices that open them.

Stage 1's `searchVariants`, `getVariant`, `listCategories` and `recordStockMovement` keep their shapes. Slice 2b changes only what they read: published entries in their current version.

## Part 1's operations

Working names from `docs/plans/stage-2-api.md` section 3, settled here in the repository's conventions:
- previews are a `POST` to a `…-previews` collection, applied by an idempotent `POST` with `PreviewApplication` (S01's, S14's and the merge's pattern);
- decisions are idempotent and versioned `POST`s to `…/decisions`;
- drafts are a versioned `PUT`.

Every Studio operation is admin's alone (`docs/TECH-DESIGN.md` section 9; cat §13.1).

| Operation | Method and path | Notes |
|---|---|---|
| `listStudioCategories` | `GET /v1/studio/categories` | Every category with its published and draft schema versions and depth |
| `createStudioCategory` | `POST /v1/studio/categories` | Idempotent; a parent, depth at most 3 (the journal's follow-up from PR #42) |
| `getStudioCategory` | `GET /v1/studio/categories/{category_id}` | |
| `saveCategorySchemaDraft` | `PUT /v1/studio/categories/{category_id}/schema-draft` | Versioned; each attribute's French label, type (a choice, a number with its unit, yes or no), whether a variant must state it, its choices, its comparison rule, whether cards show it (cat §3.1; ai §5.2) |
| `publishCategorySchema` | `POST /v1/studio/categories/{category_id}/schema-publications` | Idempotent and versioned; a published schema version never changes |
| `listStudioShopTypes` | `GET /v1/studio/shop-types` | |
| `createShopType` | `POST /v1/studio/shop-types` | Idempotent |
| `updateShopType` | `PATCH /v1/studio/shop-types/{shop_type_id}` | Versioned |
| `previewShopType` | `GET /v1/studio/shop-types/{shop_type_id}/preview` | What a merchant choosing it would browse (cat §3.1); navigation only (T65) |
| `listStudioCatalog` | `GET /v1/studio/catalog-entries` | By text, kind, state, category and family |
| `getStudioCatalogEntry` | `GET /v1/studio/catalog-entries/{entry_id}` | Its published and draft versions |
| `createCatalogFamily` | `POST /v1/studio/catalog-families` | Idempotent; a draft, with the values every variant of it states and its required attributes |
| `createCatalogVariant` | `POST /v1/studio/catalog-variants` | Idempotent; a draft in a family; exact, or generic with every required attribute (FQ53) |
| `saveCatalogVersion` | `PUT /v1/studio/catalog-entries/{entry_id}/draft` | Versioned; from the draft, else the published version; every field until the first publication, then spelling, aliases, the image, a verified barcode, newly stated attributes and newly allowed conditions; a material change answers MATERIAL_CHANGE (T64; CAT-07) |
| `previewCatalogPublish` | `GET /v1/studio/catalog-entries/{entry_id}/publish-preview` | The checks, the probable duplicates by exact attributes, and the public card as it will read (the mobile preview, cat §3.2) |
| `publishCatalogEntry` | `POST /v1/studio/catalog-entries/{entry_id}/publications` | Idempotent and versioned; CATALOG_CHECKS_FAILED with the failed checks, among them `family` (a variant only after its family) |
| `discardCatalogDraft` | `POST /v1/studio/catalog-entries/{entry_id}/draft-discards` | Idempotent and versioned; a published entry keeps its version; one never published is archived as such, since nothing is deleted |
| `previewCatalogArchive` | `POST /v1/studio/catalog-archive-previews` | Counts only (T8) |
| `archiveCatalogEntry` | `POST /v1/studio/catalog-archives` | Idempotent; PREVIEW_STALE |
| `createStudioCatalogUpload` | `POST /v1/studio/catalog-images` | Idempotent; Studio's own upload, JPEG, PNG or WebP (cat §4.2), answering the image's id and its signed upload URL; `createUpload`'s replay rules (a fresh URL until the file arrives, then STATE_CONFLICT) |
| `listStudioCatalogImages` | `GET /v1/studio/catalog-images` | The photo library, by state |
| `getStudioCatalogImage` | `GET /v1/studio/catalog-images/{image_id}` | Its record (ADR-046), state and the entries that show it |
| `createCatalogImageReadUrl` | `POST /v1/studio/catalog-images/{image_id}/read-urls` | The private original under review, through a short-lived URL (T14) |
| `decideCatalogImage` | `POST /v1/studio/catalog-images/{image_id}/decisions` | Idempotent and versioned; approve with the rights basis, the source, what it shows (exactly one variant, or representative), the French alt text and the identity checked; or reject with a reason |
| `revokeCatalogImage` | `POST /v1/studio/catalog-images/{image_id}/revocations` | Idempotent and versioned; an optional replacement, else the placeholder; answers the entries it changed and what each shows now (the web plan's ask 5) |
| `listShopTypes` | `GET /v1/shop-types` | Public |
| `searchCatalog` | `GET /v1/catalog/entries` | Public; published entries by exact identifiers, aliases, then words; filters by category, shop type, family, brand and kind; the approved image labelled exact or representative, or none for the labelled placeholder; no query text logged (T68) |
| `getCatalogEntry` | `GET /v1/catalog/entries/{entry_id}` | Public; a family with its published variants, or one variant |
| `getCategorySchema` | `GET /v1/categories/{category_id}/schema` | Public; the published attributes, for the composer's manual form |
| `countCatalogRegistrations` | `POST /v1/catalog/counts` | Signed in; per entry, the branches in the buyer's Mes zones and a request's added zones that the predicate's branch-side terms hold for and that registered it, labelled as registrations (ai §7.3; T73); an unpublished id counts zero. A read by `POST`, so ids and zones stay out of URLs |
| `listBranchProducts` | `GET /v1/branches/{branch_id}/products` | Mes produits, by state and availability |
| `registerBranchProducts` | `POST /v1/branches/{branch_id}/products` | Idempotent; explicit selections with `confirmed: true`; each row registered, unchanged or rejected with its reason (cat §12.1) |
| `updateBranchProducts` | `POST /v1/branches/{branch_id}/product-changes` | Idempotent; pause, resume, re-confirm, set availability or remove, each row with its version; a removed row is kept, removed (the app plan's bulk removal) |

Readings, flagged in the PR:
- **`setCatalogMainImage` is folded into `saveCatalogVersion`.** An image belongs to a version (cat §2.3: "correct spelling or photo quality through versioned updates"; T64), so choosing one is a new draft version.
- **The counts are an operation of their own,** `countCatalogRegistrations`, signed in. `searchCatalog` stays public like Stage 1's catalog reads (guests can browse, T19), and a count needs a buyer's zones. Guests get no counts.
- **"Review" is a draft marked ready** (`ready_for_review`). Only Studio admin writes, so the spec's draft, review, published and archived states need no second actor; publishing takes a draft in either state.
- **The labelled placeholder is no image.** An entry without an approved image carries none, and the client shows the design system's labelled placeholder (FQ19, FQ56). On `dev` Studio approves the placeholder as representative (`image: {source: "placeholder"}`); `prod` refuses it.
- **An entry's id names a family or a variant:** `app.product` or `app.variant` (ADR-044), unique across both. The public `CatalogEntry` is a union told apart by `kind`, so the app reads a family's and a variant's fields without guessing.
- **A draft is fully editable until its first publication,** and can be discarded (`discardCatalogDraft`): T64 protects a published identity, so MATERIAL_CHANGE applies only after it. An entry never published is archived when discarded, since nothing is deleted.
- **A variant publishes only after its family** (the check `family`), and states each attribute the family states with the family's value, so no public read names a draft. A shop type's public `family_ids` are its published families.
- **An exact image names the variant it shows** (cat §4.2's product association) and may be shown on it alone; a representative one goes on a family or a look-alike.
- **A revocation doesn't rewrite versions.** The versions that name a revoked image stay as they are (T64); the API resolves the image when it reads them, showing the replacement the revocation named or the placeholder, which is ADR-046's "falls back" without a second image relation.
- **The counts are the spec's honest count** (ai §7.3: real eligible branches), in the caller's own zones and a request's added zones, as a request takes them, with RATE_LIMITED as any read. An unpublished id counts zero, the same whatever the reason (T7). A count names no branch; with one branch in a small zone it tells that some branch there registered the product, which is what the buyer's screen shows.
- **Mes produits removes in the batch** (`action: "remove"`), with the batch's key, so a retry after a lost answer is answered, not refused.

New error codes, each with its message in `packages/contracts/strings/shared.errors.json`:
- `CATALOG_CHECKS_FAILED` (409; `failed_checks` names each);
- `MATERIAL_CHANGE` (422; `param` names the field: a materially different model, pack or specification is a new entry).

## Part 2's operations

From `docs/plans/stage-2-api.md` sections 3, 6 and 7, with spec §28's paths where it gives them (`/v1/intents`, `PATCH /v1/intents/{id}`, `/v1/intents/{id}/offers`, `/v1/intents/{id}/matches`). Every one is a signed-in user's, through the authorization module; none is Studio's or public.

| Operation | Method and path | Notes |
|---|---|---|
| `previewIntent` | `POST /v1/intent-previews` | The predicate's count of eligible branches for a draft's terms, naming none (ai §7.3; T73); zero answered as zero; a read by `POST`, so the terms stay out of URLs |
| `createIntent` | `POST /v1/intents` | Idempotent; the catalog identity and the version the buyer saw (T64), typed requirements (ai §5.1), condition, quantity, the private `max_total_xof`, added zones, description, warranty, alternatives, photos; NO_ELIGIBLE_BRANCH publishes nothing (ai §7.2) |
| `getIntent` | `GET /v1/intents/{intent_id}` | Its buyer alone, with the budget (T8) and `server_time` |
| `listMyIntents` | `GET /v1/me/intents` | B08, without budgets or photos |
| `updateIntent` | `PATCH /v1/intents/{intent_id}` | Versioned; answers the offers to reconfirm and those withdrawn, only offers the buyer can see (spec §28; T8, T26; FQ69); zones only added; a budget change tells no shop |
| `renewIntent` | `POST /v1/intents/{intent_id}/renewal` | Idempotent and versioned; seven more days by the server's clock, routed again (T26) |
| `closeIntent` | `POST /v1/intents/{intent_id}/closure` | Idempotent and versioned; leads end, threads read-only |
| `listLeads` | `GET /v1/branches/{branch_id}/leads` | Demandes (M05), `answer_requests`, through the predicate on every read (T65), with the leads the branch offered on after they end, as of its offer's revision; the full current set, paged; by state and category; each with its requirements, matched registrations and the branch's offer state; `server_time` |
| `getLead` | `GET /v1/branches/{branch_id}/leads/{intent_id}` | M06, `answer_requests`: the request without budget, name or phone (T8; FQ48), the branch's matching registrations (ai §7.2), its own offers |
| `reportIntent` | `POST /v1/branches/{branch_id}/leads/{intent_id}/reports` | Idempotent; to S05 (spec §19) |
| `createOffer` | `POST /v1/intents/{intent_id}/offers` | Idempotent; from one of the lead's matching registrations, for the current revision and its quantity, the total computed by the server; the predicate first, then OFFER_STALE; STOCK_CONFLICT with `available` |
| `reviseOffer` | `POST /v1/branches/{branch_id}/offers/{offer_id}/revisions` | Idempotent and versioned, the branch named (T20); a new version restating every term, which is also how an offer is reconfirmed (T26, T27); an expired offer may be revised while its lead is open |
| `withdrawOffer` | `POST /v1/branches/{branch_id}/offers/{offer_id}/withdrawal` | Idempotent and versioned, the branch named (T20) |
| `getBranchOffer` | `GET /v1/branches/{branch_id}/offers/{offer_id}` | The branch's projection, never whether the buyer sees it (T8); its photos by id, no URL (T71) |
| `listBranchOffers` | `GET /v1/branches/{branch_id}/offers` | Espace Pro's Offres: the branch's own offers by state, `server_time` |
| `getOffer` | `GET /v1/offers/{offer_id}` | The buyer's projection (B09), with `revised_at` and the previous version's terms for "Comparer les changements"; one above the budget answers NOT_FOUND (T7, T8) |
| `declineOffer` | `POST /v1/offers/{offer_id}/decline` | Idempotent and versioned: the version the buyer read; its branch reads it as declined (T27) |
| `listIntentMatches` | `GET /v1/intents/{intent_id}/matches` | The request's offers alone (FQ51; T66), current and past, only active ones reservable, none above the budget (T8); received (default), total or recent, then id (FQ61; T28); every card the same fields (T73) |
| `listIntentThreads` | `GET /v1/intents/{intent_id}/threads` | The buyer's threads, one per branch |
| `openLeadThread` | `POST /v1/intents/{intent_id}/threads` | Idempotent; the branch's one thread with the buyer, through the predicate |
| `openOfferThread` | `POST /v1/offers/{offer_id}/threads` | Idempotent; the buyer's way to the same thread from an offer (B09: ask privately) |
| `listThreadMessages` | `GET /v1/threads/{thread_id}/messages` | Its buyer and its branch's staff alone (T10, T65); the newest first |
| `sendThreadMessage` | `POST /v1/threads/{thread_id}/messages` | Idempotent; the delivery id is the `Idempotency-Key` (the app lane's need 5); staff name the branch (T20) |
| `reportThreadMessage` | `POST /v1/threads/{thread_id}/messages/{message_id}/reports` | Idempotent; by the other party, staff naming the branch |
| `createMyUpload` | `POST /v1/me/uploads` | Idempotent; a buyer's `request_photo` or `case_evidence`, JPEG or PNG up to 10 MB; `createUpload`'s replay rules |
| `getMyUpload` | `GET /v1/me/uploads/{upload_id}` | Its uploader's view of its state, never a read URL (T14) |

Readings, flagged in the PR:
- **The buyer's uploads are new operations,** `createMyUpload` and `getMyUpload`, not new purposes on `createUpload`: Stage 1's `createUpload` is served and names a merchant (the rule above), and a buyer has none. Slice 3 builds both, with the migration that makes `merchant_id` nullable for a buyer's purposes.
- **`renewIntent` also reopens a fulfilled request** for another unit, explicitly, as a new revision (spec §4: "Reopen for another unit only on explicit buyer action with fresh dates and stock"), so no separate reopen operation; a reserved or closed request answers STATE_CONFLICT.
- **An ended lead reads alike for every reason** (`LeadState` `ended`; FQ69's default): a close, an expiry, a purchase elsewhere or lost eligibility. The shop gets STATE_CONFLICT when it acts on one; `INTENT_EXPIRED` is the buyer's alone, since an expiry is the buyer's to know.
- **A branch reads its declined offer as declined** (`BranchOfferState` `declined`; T27), but never whether the buyer sees it: an offer above the budget is never declined, it is only left out (T8).
- **An offer's actual-item photos are read by the buyer and Studio alone** (T71's words): the buyer's `BuyerOffer.photos` carry short-lived URLs (T14), the branch's `BranchOffer.photo_ids` carry the ids it attached and no URL. Slice 4's plan read T71's readers more widely; the review found that against T71, so the contract keeps to it and `docs/plans/stage-2-api.md` section 7 now says so.
- **Every offer is for the quantity the request's revision asks** (spec §5: "a comparable total for the requested quantity"; "match condition, quantity"): `OfferCreate` states the quantity, as spec §28 lists it, and the server holds it to the revision's (INVALID_REQUEST naming `quantity` otherwise) and computes the total, which may not pass 1 000 000 000 F CFA. A partial offer would make the budget comparison meaningless (T8).
- **The warranty and whether alternatives are welcome are material edits** (T26), beside spec §4's product, quantity, condition and specifications, since both decide which offers comply; the description and photos aren't (shops read the current ones). An offer without warranty on a request requiring one is refused (INVALID_REQUEST naming `warranty_months`), since the shop sees the requirement.
- **Every buyer and branch write takes an `Idempotency-Key`** (T54), closing, withdrawing and declining among them, so a retry after a lost answer is answered, not refused by its own `If-Match`; declining names the version the buyer read (T27). Every merchant command names its branch (T20): revisions and withdrawals by path, messages and reports by `branch_id`.
- **A lead that ended stays readable to a branch that offered on it,** as of the revision its offer answered, with its expiry as it was; a branch that no longer qualifies gets STATE_CONFLICT on a revision, not NOT_FOUND, since it still reads its offer (T7 keeps NOT_FOUND for what the caller can't see). The predicate runs before OFFER_STALE, so a branch it doesn't admit never learns of a newer revision (T65).
- **The buyer opens a thread from an offer** (`openOfferThread`; B09's "ask privately"), the shop from a lead (`openLeadThread`): one thread per request and branch either way (T10).
- **Contact details in a description, a note or a message are warned about, never refused** (spec §4; T14): the app warns from `@monbro/domain`'s detector, and the report reason `contact_details` takes them to Studio.
- **Added zones share one name, `extra_zone_ids`,** with `countCatalogRegistrations` (part 1), at most 50, so the composer sends the same list to the count, the preview and the request.
- **The `offer_photo` purpose waits for slice 4** (above): `OfferCreate`'s `photo_upload_ids` names uploads that only slice 4 can make.

New error codes, each with its message in `packages/contracts/strings/shared.errors.json`:
- `NO_ELIGIBLE_BRANCH` (409; nothing is published or changed with no branch eligible, ai §7.2);
- `INTENT_EXPIRED` (409; the buyer's: renew first);
- `OFFER_STALE` (409; `param` `intent_revision`: the request moved since the shop read it, T26).

## Part 3's operations

From `docs/plans/stage-2-api.md` sections 3 and 8 to 10, with spec §28's paths where it gives them (`POST /v1/reservations`, `POST /v1/purchases/{id}/redeem`). Every branch operation names its branch (T20) and answers NOT_FOUND for another branch's record (T7); a capability the caller lacks there answers FORBIDDEN. None is Studio's.

| Operation | Method and path | Notes |
|---|---|---|
| `previewReservation` | `POST /v1/reservation-previews` | B22's review: the deadline reserving now would give (FQ47, by the server's clock, T1), where and when to collect, and the total, as spec §14 asks before reserving; `createReservation`'s body and checks; nothing held |
| `createReservation` | `POST /v1/reservations` | Idempotent; the offer at the version reviewed, and its branch, variant, quantity and accepted total as that version states them (spec §28's inputs); one transaction rechecks and reserves (T23); the checks in a stated order: NOT_FOUND for an offer the caller can't see, before any term is compared (T7, T8), then INVALID_REQUEST, OFFER_STALE, STATE_CONFLICT, INTENT_EXPIRED, STOCK_CONFLICT with `available` |
| `getReservation` | `GET /v1/reservations/{reservation_id}` | Its buyer alone (B22, B23): the terms as reserved (T72), where and when to collect, `server_time`; expired at read time after the deadline unless a case holds it; never the code |
| `listMyReservations` | `GET /v1/me/reservations` | B22's À retirer then history; B04's pickup due |
| `cancelReservation` | `POST /v1/reservations/{reservation_id}/cancellation` | Idempotent and versioned; releases once (A05), held by a case or not; the request active again if still valid |
| `getPickupCode` | `GET /v1/reservations/{reservation_id}/pickup-code` | The only answer carrying the code (T13): its buyer, any device, from the encrypted copy |
| `reissuePickupCode` | `POST /v1/reservations/{reservation_id}/pickup-code-reissues` | Idempotent; the old code void, audited, throttled; the answer carries no code, since a command's answer is kept for retries |
| `listBranchReservations` | `GET /v1/branches/{branch_id}/reservations` | M12, `confirm_pickups`: by reference, never a code, name or phone (FQ48); a lapsed one reads expired, its units already free |
| `listBranchPurchases` | `GET /v1/branches/{branch_id}/purchases` | M16, `confirm_pickups`: by M16's filters (ready, on hold, collected, cancelled), or by the reference the buyer shows (spec §14's lookup without the secret) |
| `getBranchPurchase` | `GET /v1/branches/{branch_id}/purchases/{purchase_id}` | M17: what to hand over and collect, read again after a timeout (spec §14) |
| `redeemPurchase` | `POST /v1/purchases/{purchase_id}/redeem` | Idempotent; `confirm_pickups` at the branch named in the body (T20); the code, the expected balance and the shop's receipt number when money is due (spec §28); one transaction (T25), its checks in a stated order; the receipt |
| `getPurchase` | `GET /v1/purchases/{purchase_id}` | Its buyer alone (B23, B24): state, receipt, review |
| `listMyPurchases` | `GET /v1/me/purchases` | B24's history |
| `getBranchDashboard` | `GET /v1/branches/{branch_id}/dashboard` | M04: each count only for a capability the caller holds there (T20), absent otherwise |
| `createReview` | `POST /v1/purchases/{purchase_id}/review` | Idempotent; once, after the handover (spec §20); five ratings apart and an optional text; answers the author's `MyReview` |
| `listBranchReviews` | `GET /v1/branches/{branch_id}/reviews` | `manage_branches` (FQ70): the branch's `BranchReview`s, those Studio hid included, without their time (FQ44) |
| `respondToReview` | `POST /v1/branches/{branch_id}/reviews/{review_id}/response` | Idempotent; once (spec §20); `manage_branches` (FQ70) |
| `reportReview` | `POST /v1/branches/{branch_id}/reviews/{review_id}/reports` | Idempotent; `ReportCreate`; to Studio, which keeps or hides it (FQ44); Studio's side is part 4's |
| `getPublicStorefront` | `GET /v1/storefronts/{public_id}` | Public (W03, B31): `PublicStorefront` unchanged, as M20's preview reads it (T9), the merchant's other published branches for B31's toggle, `server_time`; unknown and unpublished alike (T7, T16) |
| `listStorefrontReviews` | `GET /v1/storefronts/{public_id}/reviews` | Public: FQ44's fields with their summary, never the buyer, the purchase or its price |

The app lane's asks for M07 (relayed 11 December 2026, answered yes the same day), declared here and built by the slices that serve them:
- `BranchProductSelection` gains an optional `availability` (unknown when left out; slice 2c). A row naming an active registration again changes nothing, its availability included.
- `listCatalogBrands` (`GET /v1/catalog/brands`, public; slice 2b): the brands of the published variants matching `searchCatalog`'s filters but `kind` (only variants have a brand), by name, each with its count; spellings differing only by accents or case are one brand, as `searchCatalog`'s `brand` filter treats them, so the counts agree; it names no shop, price or stock.
- `CatalogEntryPage` gains `total`, the matching published entries counted at that read (slice 2b); paging stays by cursor (spec §28).

Readings, flagged in the PR:
- **`findBranchPurchase` is `listBranchPurchases`' `reference` filter,** and `getBranchPurchase` reads one purchase by id for M17 and its recovery after a timeout. The reference is never a secret (FQ48); a reference from another branch lists nothing, as a missing one does (T7).
- **A reservation states its branch, variant and quantity,** as spec §28 lists them for `POST /reservations`, and the server holds each to the offer version named (INVALID_REQUEST naming the field otherwise), as part 2 does with an offer's quantity; a newer version, a revision of the request or a lapsed offer answers OFFER_STALE. Visibility comes first: an offer the caller can't see answers NOT_FOUND before any term is compared, so INVALID_REQUEST never confirms another buyer's offer (T7).
- **The buyer reviews the deadline before reserving** (`previewReservation`): spec §14 asks to "confirm pickup address, deadline and total before reserving", and FQ47's deadline depends on the server's clock and the branch's hours, which the app must not compute itself (T1).
- **No release by the branch.** A reservation past its deadline reads expired at every read, its units freed then (T1; A05), so a shop's release after the deadline would have nothing to do, or would be a second way to free the same units and would rewrite the buyer's history. M12 shows it expired. FQ45's default stands: a shop never ends a buyer's reservation before its deadline. The plan's `releaseReservation` and a `released` state are dropped.
- **A case's hold is `on_hold`, beside the state** (spec §27: facets apart; M16: sale and refund apart), on the reservation and the purchase alike: while held, the reservation doesn't lapse and isn't handed over (PURCHASE_ON_HOLD); the case's resolution releases it once or sets a new deadline (slice 8; spec §9: "existing commitments and holds require explicit resolution"). The buyer can still cancel it, and still reads the code; the handover refuses it. Holds come from part 4's cases.
- **A stock exception is a flag, not a hold** (`stock_exception`; spec §9): the reservations of a line whose count found fewer units stay counted and can still be collected at their accepted terms or cancelled, while operations follow up; new reservations of the line pause (slice 5). Holding every reservation of the line for one missing unit would block buyers the stock still covers.
- **A redemption checks, in order:** the caller's capability at the branch named (FORBIDDEN, before anything is looked up); the purchase at that branch (NOT_FOUND); handed over or cancelled (STATE_CONFLICT); held (PURCHASE_ON_HOLD); past its deadline (STATE_CONFLICT, which the board already shows the cashier and which says nothing of any buyer); the balance (BALANCE_CHANGED); then the code. A wrong or replaced code answers PICKUP_CODE_REFUSED, one neutral answer for each (T25). The plan's "wrong, expired or replaced" reads so: an expired code is a reservation past its deadline, refused before any code is compared.
- **No pickup code in any answer but `getPickupCode`'s:** not the reservation's, a reissue's or a redemption's, nor any list. A command's answer is kept for its retries, and so is a digest of its body: for `redeemPurchase`, the body is digested with the code replaced by its keyed digest (`PICKUP_KEY`'s, slice 5k), since an unkeyed hash of six digits can be reversed (T13; slice 6 tests it). The contract test checks that no other answer field ends in "code" or takes six digits, and that the mock's code appears in `getPickupCode`'s examples alone.
- **`findBranchPurchase` is `listBranchPurchases`' `reference` filter,** and `getBranchPurchase` reads one purchase by id for M17 and its recovery after a timeout. The reference is never a secret (FQ48); a reference from another branch lists nothing, as a missing one does (T7). On every branch operation the capability is checked on the branch named before the record is looked up, so FORBIDDEN never tells whether an id exists there.
- **Every state is as of the read** (T1): the lists' filters, B04's pickup due, M16's board and a purchase whose reservation lapsed (`cancelled`).
- **Three review projections** (T9): `PublicReview` for anyone (FQ44); `MyReview` for its author, with when it was written and whether Studio hid it, never that the branch reported it; `BranchReview` for the branch, with whether it reported it, and no time beyond the purchase's month, so a shop can't match a review to its handover times (FQ44's reason). The author's review comes back in their purchase (`Purchase.review`), so B24 needs no separate read; the branch reads its reviews through `listBranchReviews`, which the plan didn't name but `respondToReview` and `reportReview` need.
- **Reviews are answered and reported by the owner or a manager** (`manage_branches`): FQ70, with that default, since spec §20 says only "merchant response". Under `/v1/branches/{branch_id}/`, the path names the branch and the bodies don't repeat it, as part 2's `reportIntent` does (`ReportCreate`).
- **`PublicStorefront` doesn't change,** since `getStorefrontPreview` serves it (the rule above): `getPublicStorefront` wraps it with the merchant's other published branches, each with its standing so B31's toggle can label a closed one, and `server_time`; its reviews are their own read. The storefront lists no registered product, stock or price (ai §1.2): fresh prices and Plans d'offre come with Stages 3 and 6.
- **The pickup's "instructions"** (spec §14 step 2; B23) are the app's own copy, the same for every branch: what to check, then when to show the code. A branch's own pickup note would be a new product field, which no source asks for.
- **A receipt's `outstanding_xof` is always 0 in Stage 2,** since the counter collects the whole balance; it stays as B22's and B24's line for Stage 4's deposits. The shop's receipt number is taken as written (up to 40 characters).

New error codes, each with its message in `packages/contracts/strings/shared.errors.json`:
- `PICKUP_CODE_REFUSED` (422; one neutral answer for a wrong or replaced code, T25);
- `BALANCE_CHANGED` (409; the amount to collect moved since the cashier confirmed it, spec §28);
- `PURCHASE_ON_HOLD` (409; a support case holds it, spec §14, §17).

## Part 4's operations

From `docs/plans/stage-2-api.md` sections 3 and 11, the web lane's S04 and S05 asks (its plan's section 7, ask 4; handoff 3's part 3 frames F01 to F11) and the app lane's B30 (its plan's slice 10; handoff 3's part 1 frames F51 to F55). A buyer's case answers its buyer alone, another's NOT_FOUND (T7). Every Studio operation names its roles: support and admin find, open and work cases and read what was reported; only admin decides what was reported; finance has nothing here until Stage 4's money cases (spec §32: least privilege). Built in slice 8.

| Operation | Method and path | Notes |
|---|---|---|
| `createSupportCase` | `POST /v1/support-cases` | Idempotent; B30: a pickup problem (a reservation still reserved: holds its purchase from then, PURCHASE_ON_HOLD at the counter, the deadline waiting; spec §14, §17), a purchase problem (a purchase handed over), a deletion request or another matter, with the statement and up to five `case_evidence` photos of the buyer's own; one open case per subject (STATE_CONFLICT) |
| `listMySupportCases` | `GET /v1/me/support-cases` | The buyer's cases, `server_time` beside them |
| `getSupportCase` | `GET /v1/support-cases/{case_id}` | Its history without Studio's internal notes or who acted, its evidence through URLs signed for the buyer (T14), its resolution with the money (0 online and 0 to refund in Stage 2, T44) and its appeal |
| `addSupportCaseMessage` | `POST /v1/support-cases/{case_id}/messages` | Idempotent; a text, photos or both ("Ajouter une précision", "Renvoyer cette photo"); a resolved case STATE_CONFLICT |
| `appealSupportCase` | `POST /v1/support-cases/{case_id}/appeal` | Idempotent and versioned; once, on a resolved case (spec §17's appeal route); changes nothing done |
| `searchStudioAccounts` | `POST /v1/studio/account-searches` | S04 / Recherche masquée: the number's last four to eight digits or a reference, in the body, never logged, kept or cached; at most 20 masked accounts, `more` past that; none is "Aucun compte trouvé" (T13) |
| `createStudioSupportCase` | `POST /v1/studio/support-cases` | Idempotent; a case for an account found, when the person asked another way: a lost or recycled number (`account_recovery`, Studio's alone, since that buyer can't sign in), a deletion, another matter |
| `openStudioAccount` | `POST /v1/studio/account-accesses` | Idempotent; S04 / Motif d'accès: the account opened for one of its own cases, with the reason, audited first; the access is the operator's own and lasts an hour |
| `getStudioAccount` | `GET /v1/studio/account-accesses/{access_id}` | S04 / Compte through that access, still masked, with the actions the roles allow; an access that ended STATE_CONFLICT |
| `revokeStudioAccountSessions` | `POST /v1/studio/account-accesses/{access_id}/session-revocations` | Idempotent; ends the account's sessions with the reason, recorded in the case; answers how many (the web plan's ask 4) |
| `recordStudioAccountRequest` | `POST /v1/studio/account-accesses/{access_id}/account-requests` | Idempotent; S04 / Récupération ou suppression: a recovery or a deletion recorded with the reason; the account's state before and after (S04 / Demande traitée) |
| `listStudioSupportCases` | `GET /v1/studio/support-cases` | S04's queue, holds first, each account masked |
| `getStudioSupportCase` | `GET /v1/studio/support-cases/{case_id}` | One case: its subject's states and amounts (never the code or a budget), its evidence signed for the operator and audited, every step with who acted |
| `updateStudioSupportCase` | `POST /v1/studio/support-cases/{case_id}/actions` | Idempotent and versioned; one step: take, note (internal), message (to the buyer), resolve (the outcome, the buyer's words, the internal reason), answer the appeal |
| `listStudioIntentReports` | `GET /v1/studio/intent-reports` | S05 / Demandes: one row per reported request, the buyer by a masked reference, the reasons, since when; never a budget (T8) |
| `getStudioIntent` | `GET /v1/studio/intents/{intent_id}` | S05 / Demande: a reported request without its budget, its reports, offers, threads and reservations counted, its decisions; a request no one reported NOT_FOUND |
| `previewStudioIntentRemoval` | `POST /v1/studio/intent-removal-previews` | ux §19's review before deciding: the open offers by branch and the counts, owned by the operator; a request already removed STATE_CONFLICT |
| `dismissStudioIntentReports` | `POST /v1/studio/intents/{intent_id}/report-dismissals` | Idempotent; admin's; the reports dismissed, the request kept; none open STATE_CONFLICT |
| `removeStudioIntent` | `POST /v1/studio/intent-removals` | Idempotent; admin's; the preview applied with the reason: out of every branch's queue, open offers ended for their branches (FQ69), threads read-only, reservations and receipts kept; answers the counts applied; PREVIEW_STALE when they moved (the web plan's ask 4) |
| `listStudioReviewReports` | `GET /v1/studio/review-reports` | S04 / Avis signalés, never the buyer's name (FQ44) |
| `getStudioReviewReport` | `GET /v1/studio/review-reports/{report_id}` | S04 / Avis signalé: the review, the branch's response, the report, the decision |
| `decideStudioReviewReport` | `POST /v1/studio/review-reports/{report_id}/decision` | Idempotent; admin's; kept or hidden with the reason; a hidden review leaves W03, B31 and the averages and stays recorded (spec §20) |
| `listStudioMessageReports` | `GET /v1/studio/message-reports` | Reported thread messages (spec §19's "reported messages"), each as its snapshot when reported, never the thread |
| `decideStudioMessageReport` | `POST /v1/studio/message-reports/{report_id}/decision` | Idempotent; admin's; kept or hidden with the reason; `ThreadMessage.hidden` with an empty body for both sides |

Readings, each a working reading the review checks:
- **The case is the gate to an account** (T13): a search answers masked accounts only, by a random account reference and the number's last two digits; opening one names a case of that account and a reason, recorded before anything is shown; the access is a record of its own, the operator's alone, for an hour, so the account's page reads again without a new reason while it lasts, and every action names it. `createStudioSupportCase` exists because a buyer who lost their number can't open a case themselves; the frames show a case ("AS-4827 · Numéro perdu") before the account opens.
- **The account's reference** is new: a random reference like a reservation's, named nowhere else, so support can copy one (build spec §24). The buyer's own app doesn't show it in Stage 2 (no frame asks); a buyer gives a reservation's reference or their number's digits.
- **A search takes four to eight digits**: two would match about one account in a hundred. Eight is the whole local number, typed by support from the call and never kept; the answer still shows two.
- **`decideStudioIntentReport` is two operations,** `dismissStudioIntentReports` and `removeStudioIntent`, so each keeps the contract's convention: a change that applies a preview refuses with PREVIEW_STALE, a decision on a record already decided with STATE_CONFLICT (`contract.test.ts` "give each of a preview's refusals its own code").
- **A removed request's offers read `ended` for their branches** (FQ69's state: ended with the lead, for a reason it isn't told), not a new "suspended" state, so a shop learns nothing of the moderation; the buyer keeps reading their request.
- **A hold's resolution** releases it once: `hold_lifted` (the handover may go ahead, with a new deadline by FQ47's rule when the old one passed) or `reservation_cancelled` (released once, units free, code invalid); `closed` for everything settled outside Mon Bro. In Stage 2 nothing is paid online, so a resolution's money reads 0 online and 0 to refund (T44); the counter's payment is shown as it was.
- **An appeal is answered, not re-decided**: the resolution stands and Studio's answer is recorded; a remedy agreed with the shop goes in the answer. Appeals of Studio's moderation decisions (reviews, requests) come with Stage 8's appeals, as Stage 1 left verification's.
- **Reported messages are part 4's** although no frame shows their queue: spec §19 names them in the accounts and support queue, and part 2's `reportThreadMessage` sends them somewhere. The web lane adds the screens when it schedules them; `ThreadMessage` gains `hidden` (part 2's schema, not yet served, so it may change).
- **Evidence for Studio** is read through URLs signed for the operator in `getStudioSupportCase`, each read audited (spec §32's restricted evidence download), rather than a read-URL operation per photo as S03's documents have: a case's photos are the buyer's own, re-encoded and stripped (T14), not identity documents.
- **`StudioOverview`'s queues** (`support_cases`, `intent_reports`, `review_reports`, `message_reports`) come with slice 8's own commit, since the API serves the overview.

## Tests first

In `packages/contracts/src/contract.test.ts`:
- 88 operations after part 1 (55 and 33), 114 after part 2 (and 26), 135 after part 3 (and 21: the counter's 20 and `listCatalogBrands`), 159 after part 4 (and 24);
- part 4: every answer a case's buyer reads (`SupportCase`, `SupportCasePage`) and every Studio answer on accounts, cases and what was reported (`StudioAccountSearchResult`, `StudioAccountView`, `StudioAccountAction`, `StudioSupportCase`, `StudioSupportCasePage`, `StudioIntentReportPage`, `StudioIntent`, `StudioIntentRemovalPreview`, `StudioIntentDecision`, `StudioReviewReport`, `StudioReviewReportPage`, `StudioMessageReport`, `StudioMessageReportPage`) pinned field by field at every depth, the operations found from their paths, so no internal note reaches a buyer and no budget, whole number, code or buyer's name reaches Studio unseen (T8, T9, T13; FQ44); `ThreadMessage.hidden` pinned with the thread; the search a `POST` with no query and no path parameter, and no operation's query naming digits, a phone or a reference but `listBranchPurchases`'s reference; opening an account naming its case and reason; four to eight digits or a reference; no Studio operation here for finance, and only admin deciding what was reported; `removeStudioIntent` among PREVIEW_STALE's users, the three report decisions among STATE_CONFLICT's; a case's money never refunds more than was paid and nothing online in Stage 2; the request schemas: a case with a statement and one to five distinct photos, never `account_recovery` from a buyer, a subject a reservation, purchase or request; an addition with a text or photos; a case's step one of five, a resolution with the buyer's words and the reason apart;
- part 3: the pickup code in one answer only, `getPickupCode`'s, a signed-in `GET` (T13), no other answer field ending in "code" (but `Error.code` and the public `Locality.country_code`) or taking six digits, and the mock's code in `getPickupCode`'s examples alone; every answer a branch's staff read at the counter and on reviews (`BranchReservationPage`, `BranchPurchase`, `BranchPurchasePage`, `BranchDashboard`, `BranchReview`, `BranchReviewPage`) and every public storefront answer (`PublicStorefrontView`, `PublicReviewPage`) pinned field by field at every depth, the operations that answer them found from their paths, so no buyer name, phone, budget, code, purchase or review time reaches a shop or a guest unseen (T8, T9, T13; FQ44, FQ48); every example adds up (an offer's or a reservation's total, a receipt's payments, nothing to collect once handed over); `CatalogEntryPage.total` and `CatalogBrandPage` pinned with the catalog; the request schemas: a reservation stating its source and version, branch, variant, quantity and a whole positive total; a redemption with six digits, the balance and the shop's receipt number as written, up to 40 characters; a review with five whole ratings from 1 to 5; a response without the branch the path names; a registration's availability from its three values;
- part 2: the budget only in `Intent.max_total_xof`, reached only by the buyer's own five request operations, none public or Studio's (T8); every answer a branch's staff read on demand (`Lead`, `LeadPage`, `BranchOffer`, `BranchOfferPage`, `Thread`, `ThreadMessagePage`) pinned field by field at every depth, with no photo URL in the branch's offers (T71), as part 1 pins the catalog, so no budget, buyer name, phone, other zone or other shop's offer reaches a shop unseen (T8, T10; FQ48); `PrivatePhoto.url` joins the URL list (signed for each reader after the check, T14); the request schemas: a request by catalog identity and version, typed requirements with no `inferred` source before Stage 2A, a whole positive budget, at most 50 added zones and 4 photos; an edit with at least one field and no zone removal; an offer from a registration for a revision, whole amounts, at most 5 fees, its quantity stated, no total sent; a message as the buyer or as the branch named, never with an author's name; a revision restating every term; a buyer's upload as JPEG or PNG up to 10 MB, never a merchant's purpose;
- the preview codes: `archiveCatalogEntry` joins PREVIEW_STALE's users;
- URLs: `CatalogImageSize.url` (an approved public derivative) and `ImageReadUrl.url` (Studio's short-lived URL) join the list;
- every public catalog answer, and Mes produits' answers, pinned field by field at every depth (`CatalogEntry`, `CatalogEntryPage`, `CategorySchema`, `ShopTypeList`, `BranchProductPage`, `BranchProductBatch`), as `PublicStorefront` is, so nothing added to a shared schema reaches guests or shops unseen; each public catalog read answers one of them;
- `countCatalogRegistrations` names no shop, branch, price, stock or quote;
- the request schemas: a registration only with `confirmed: true`, one to 100 distinct rows; a change batch with `remove`, no row twice; a variant with one or both conditions and one image choice; a schema's attribute by its type (choices only for a choice, a unit and an order only for a number); an exact image's approval naming its variant; counts in at most 50 added zones.

The tests that check every operation's example, every error's message and example, every open answer and no unknown key run on the new operations as on the others. `mock.test.ts` reads every new `GET` from Prism.

In the API, `services/api/src/routes.ts` plans the 33 operations with the slice that builds each (2b, 2p, 2c), part 2's 26 with slices 3 and 4, part 3's 20 with slices 5, 6 and 7 and `listCatalogBrands` with 2b, part 4's 24 with slice 8, and `app.test.ts` checks them. The Studio smoke tests (`pnpm --filter @monbro/studio test:smoke`) run before the push; nothing they use changes.

## For the other lanes

Sent through the coordinator once each PR opens:
- part 1, web: the S02 operations, the photo library's states, the CSP host (`SUPABASE_URL`), and what waits for 2d;
- part 1, app: the catalog's public reads, the counts, Mes produits, and what waits for 2d;
- part 2, app: the composer's preview and publish, B08's list and edits, B09's matches, offers and their previous version, M05 and M06, Offres' list of the branch's offers, threads opened from either side, the buyer's uploads, the new error codes, the shop's offer photos by id only (T71), every offer for the requested quantity, and that part 3 brings the counter; the web lane has nothing in part 2 (S05's reports land in part 4).
- part 3, app: B22 to B24 (the review before reserving with its deadline, reserving with the version reviewed, the pickup code read on its own while B23 is open, the reissue, the receipt and the review in the purchase), the hold (`on_hold`) and the stock exception as flags beside the state, M04's counts by capability, M12's reservations with no release (a lapsed one reads expired), M16's board with its filters and the reference lookup, M17's handover with the expected balance and the three new codes, B31's storefront with the other branches and their standing, FQ70, and the three M07 asks (`listCatalogBrands` without `kind`); part 3, web: W03's `getPublicStorefront` and `listStorefrontReviews` (the site's public reads, unknown and unpublished alike), and that S04, S05 and Studio's review reports are part 4's.
- part 4, app: B30's case from a reservation, a purchase or Moi with its statement and up to five `case_evidence` photos, a photo sent again into the same case, the hold (`on_hold`, PURCHASE_ON_HOLD at the counter), the history, the resolution with its money (0 online, 0 to refund in Stage 2), the appeal once; a buyer can't open `account_recovery`; `ThreadMessage.hidden` (a message Studio hid, with an empty body); part 4, web: S04's search (a POST body, four to eight digits or a reference), the case before an account opens, the access and its hour, the account masked with its allowed actions, the session revocation's count, recovery and deletion recorded with the state before and after, the cases' queue and steps; S05's queue, the request without budget, the removal's preview and `removeStudioIntent` (PREVIEW_STALE), `dismissStudioIntentReports`; reported reviews and messages and their decisions (admin only); `StudioOverview`'s queues with slice 8.
