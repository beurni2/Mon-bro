# Stage 2, api slice 2: the contract

Part 1 on branch `api/st2-contract`, from `main` at `d081633`, merged as PR #90 (`2370df8`). Part 2 on `api/st2-contract-demand`, from `main` at `2370df8`. Lane: api. `docs/plans/stage-2-api.md` section 3; the index `docs/plans/stage-2.md`. The founder said to start Stage 2 on 11 December 2026 at 02:13 UTC, in the api thread.

## Goal

Every Stage 2 operation goes into the contract with the mock's examples before any route, so the app and web lanes build on the mock at once, as Stage 1's contract slice did (`docs/plans/stage-1-contract.md`).

No new dependency. TypeBox 1.4.8 and Prism 5.16.0, as `packages/contracts/package.json` pins them.

## Three PRs, the catalog first

`docs/plans/stage-2-api.md` puts about 90 operations in one PR, to be split if its review asks (R5). This slice splits from the start, so that each review reads one subject and each part reaches the other lanes as soon as it merges. The order is the slices' own: cat §14.3's catalog first (slices 2b to 2d, the web lane's slices 2 and 3, the app lane's Mes produits), then demand (slices 3 and 4), then the counter and Studio (slices 5 to 8).
- **Part 1 (`api/st2-contract`, PR #90, merged): the catalog.** Studio's catalog and photographs (S02; served by slices 2b and 2p), the catalog's public reads, and Mes produits (M07; slice 2c): 33 operations.
- **Part 2 (`api/st2-contract-demand`, this branch): demand.** Requests, Demandes, offers, matches, threads and the buyer's uploads (slices 3 and 4): 26 operations (24, and two its review asked for).
- **Part 3 (`api/st2-contract-counter`, from `main` once part 2 merges):** reservations, pickup codes, purchases and redemption, Espace Pro's dashboard, reviews, the storefront, support and Studio's S04 and S05 (slices 5 to 8). Part 2's first draft held all of it; at about 60 operations its review would read two subjects again, so the counter and Studio split off, the "Support and Studio" cut R5 foresaw, widened to the counter.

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

## Tests first

In `packages/contracts/src/contract.test.ts`:
- 88 operations after part 1 (55 and 33), 114 after part 2 (and 26);
- part 2: the budget only in `Intent.max_total_xof`, reached only by the buyer's own five request operations, none public or Studio's (T8); every answer a branch's staff read on demand (`Lead`, `LeadPage`, `BranchOffer`, `BranchOfferPage`, `Thread`, `ThreadMessagePage`) pinned field by field at every depth, with no photo URL in the branch's offers (T71), as part 1 pins the catalog, so no budget, buyer name, phone, other zone or other shop's offer reaches a shop unseen (T8, T10; FQ48); `PrivatePhoto.url` joins the URL list (signed for each reader after the check, T14); the request schemas: a request by catalog identity and version, typed requirements with no `inferred` source before Stage 2A, a whole positive budget, at most 50 added zones and 4 photos; an edit with at least one field and no zone removal; an offer from a registration for a revision, whole amounts, at most 5 fees, its quantity stated, no total sent; a message as the buyer or as the branch named, never with an author's name; a revision restating every term; a buyer's upload as JPEG or PNG up to 10 MB, never a merchant's purpose;
- the preview codes: `archiveCatalogEntry` joins PREVIEW_STALE's users;
- URLs: `CatalogImageSize.url` (an approved public derivative) and `ImageReadUrl.url` (Studio's short-lived URL) join the list;
- every public catalog answer, and Mes produits' answers, pinned field by field at every depth (`CatalogEntry`, `CatalogEntryPage`, `CategorySchema`, `ShopTypeList`, `BranchProductPage`, `BranchProductBatch`), as `PublicStorefront` is, so nothing added to a shared schema reaches guests or shops unseen; each public catalog read answers one of them;
- `countCatalogRegistrations` names no shop, branch, price, stock or quote;
- the request schemas: a registration only with `confirmed: true`, one to 100 distinct rows; a change batch with `remove`, no row twice; a variant with one or both conditions and one image choice; a schema's attribute by its type (choices only for a choice, a unit and an order only for a number); an exact image's approval naming its variant; counts in at most 50 added zones.

The tests that check every operation's example, every error's message and example, every open answer and no unknown key run on the new operations as on the others. `mock.test.ts` reads every new `GET` from Prism.

In the API, `services/api/src/routes.ts` plans the 33 operations with the slice that builds each (2b, 2p, 2c), part 2's 26 with slices 3 and 4, and `app.test.ts` checks them. The Studio smoke tests (`pnpm --filter @monbro/studio test:smoke`) run before the push; nothing they use changes.

## For the other lanes

Sent through the coordinator once each PR opens:
- part 1, web: the S02 operations, the photo library's states, the CSP host (`SUPABASE_URL`), and what waits for 2d;
- part 1, app: the catalog's public reads, the counts, Mes produits, and what waits for 2d;
- part 2, app: the composer's preview and publish, B08's list and edits, B09's matches, offers and their previous version, M05 and M06, Offres' list of the branch's offers, threads opened from either side, the buyer's uploads, the new error codes, the shop's offer photos by id only (T71), every offer for the requested quantity, and that part 3 brings the counter; the web lane has nothing in part 2 (S05's reports land in part 3).
