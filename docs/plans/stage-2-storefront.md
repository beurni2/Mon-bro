# Stage 2, slice 7: the public storefront (`api/st2-storefront`)

The api lane's slice 7 (`docs/plans/stage-2-api.md` section 10). Sources: spec §18 (a branch's public storefront; Studio's verification and restriction), §20 (reviews), §21 (closures and suspensions), §32 (public active storefronts); ux W03, B31, M20; ai §1.2 (no public merchant listings); T1, T6, T7, T9, T16, T65; FQ19, FQ42, FQ44, FQ88. Its two operations were declared in the contract's part 3 (PR #95) and planned in `services/api/src/routes.ts`. W03 is the web lane's (`docs/plans/stage-2-web.md`, slice 5, built on the mock as PR #106); B31 is the app lane's.

## 1. Two PRs

- **Part 1, this PR (`api/st2-storefront`):** the two public reads, the authorization module's decision for them, and the privacy matrix's rows. No migration and no contract change. A public storefront's `photos` is empty, FQ19's labelled missing-photo state, until part 2.
- **Part 2 (`api/st2-storefront-photos`):** the branch photos' public copies (section 5). It needs a migration (0031), two worker jobs and ADR-056 (the coordinator's number), because it removes stored objects automatically (a photo taken off, a merchant no longer published), which `CLAUDE.md` puts on the ask-first list and ADR-046 approved for the catalog's images alone.

The split keeps part 1 small and lets the web lane read W03 on `dev` now; part 2's photos then appear on W03 and B31 without a contract change.

## 2. The API (`services/api/src/storefront.ts`)

- **`storefront.public`,** a new request in the authorization module (`services/api/src/authz/decide.ts`), the journal's follow-up "a `public.read` decision": given the branch's facts as the database has them (its merchant's verification's status, when Studio decided it, when the branch was added), or none for a `public_id` nobody holds, it allows anyone, signed in or not, when `storefrontPublished` says so, and answers NOT_FOUND otherwise. It's decided before the guest refusal, so a session changes nothing (T16). A storefront is published once its merchant's verification is approved or restricted (spec §18, §32) and the branch was there when Studio decided (FQ88's default); before that, and after a refusal, it's missing to everyone, its own staff included (they read M20's preview), the same answer as a `public_id` nobody holds (T7). The preview's `published` and the public page's other branches ask the same function, so the rule lives in the module alone (T6). For a verification approved with no decision recorded (`dev`'s seed), its creation stands for the decision.
- **`getPublicStorefront`** (W03, B31): the same `PublicStorefront` as M20's preview, from one function (`storefrontOf`, moved from `pro.ts` with `getStorefrontPreview`), so the two can't disagree on a field (T9); its `photos` empty (part 1; the public read doesn't read them); the merchant's other published branches, each with its public id, name, zone and standing, ordered by name (French collation), then public id; and `server_time` (T1). One statement reads every branch's standing and publication facts (`branchLines`), so the storefront and its links can't disagree. No registered product, stock or price (ai §1.2); no member of staff, phone, document or private id (T9, T16).
- **Standing** (FQ42): `closed` when the branch's zone or locality is closed or the branch or its merchant is suspended (every feature switched off from S14, `app.branch_suspended`), `restricted` when its merchant's verification is, `verified` otherwise. A closed branch stays published, so a link to it still explains it (the contract's description; FQ42's default words, the app's and W03's).
- **`listStorefrontReviews`** (W03, B31; spec §20; FQ44): the branch's reviews Studio hasn't hidden (FQ44's default: public at once), as `review-reads.ts` projects them for everyone (`publicReviewOf`, which the buyer's and the branch's projections now spread): the five ratings, the text, the purchase's month and the branch's response with its time; never the buyer, the purchase, its price, the review's own time or a day. Newest month first, then by id, both descending, as the branch's own list orders them (never by the instant written, FQ44). Paged by a review of the branch's as the cursor, a hidden one included, so a review Studio hides between two pages leaves the paging whole; any other cursor (malformed, unknown, another branch's) INVALID_REQUEST naming `cursor`, judged after the storefront, so an unpublished one answers NOT_FOUND first (T7). Its summary, read in the page's own statement so the two agree (each statement reads afresh under READ COMMITTED): the visible reviews counted and each rating's average to one decimal (`round(avg::numeric, 1)`, half away from zero), absent with none. The page follows `review_by_branch`'s order, so the index serves it; `listBranchReviews` now does too.
- **`getStorefrontPreview`** moves to `storefront.ts` unchanged.
- **No per-caller limit.** Both are public reads like the catalog's (`searchCatalog`, `getCatalogEntry`), which take none; `docs/TECH-DESIGN.md` section 6 names rate limits on sign-in codes, pickup attempts, price inquiries and thread messages only. The site renders W03 on its server, so every guest's read reaches the API from the site's one address: a limit per address would limit the site, and one per guest would need the site to forward the guest's address under a credential of its own. B31 calls the API from phones, where Fly's proxy address would do, but one rule for both reads is simpler and safer to reason about. Neither is part 1's, so this departs from `docs/plans/stage-2-read-limits.md` section 1, which expected one here from Fly's proxy address: the catalog's public reads and these two stay unlimited per caller, as they are today, and a per-caller limit for public reads is a follow-up before `prod` (at Fly's edge, or from an address the site forwards under its own credential), flagged in the PR.

## 3. Readings, flagged in the PR

- **Published** follows the merchant's verification, never a branch's own state, for the branches Studio saw (spec §18 verifies the merchant): `other_branches` lists them, each with its standing. A branch added after Studio decided stays off the public page (FQ88's default); text edited after approval shows at once, as offers and receipts already show it.
- **A restricted merchant's storefront is public,** with `restricted` (FQ42's default); a rejected or unreviewed one's isn't.
- **A suspended branch reads `closed`,** never missing, as a closed zone does (spec §21; the contract).
- **The summary counts only visible reviews**; a hidden one leaves its averages.
- **Rounding:** half away from zero, one decimal (Postgres `numeric` rounding).
- **The response's time** is public, as the contract's `ReviewResponse.responded_at` says: it tells that the purchase was on or before that day, which FQ44 keeps to the month for the review itself. Flagged for the founder under FQ44; the branch already knows its handovers.

## 4. Tests

- **Route tests** (`tests/src/counter/storefront.test.ts`):
    - a published storefront reads the same for a guest, the buyer, the owner, a competitor and Studio; it equals the preview's storefront with `photos: []`, with `server_time` at the server's clock, and carries no photo id, merchant, branch or owner id, phone or private bucket;
    - draft, submitted, needs-information and rejected merchants: 404, the same body as an unknown id's, for a guest, the owner and a manager, on both reads, with or without a cursor; restricted reads 200; a branch added after Studio's decision 404 alike, left out of the other branches, its preview not published (FQ88);
    - standing and the other branches: a second branch in another zone, there when Studio decided; verified, then restricted; a suspended branch reads closed, still published;
    - reviews: an empty page; four handed purchases reviewed, two a month later, one more hidden by Studio, one answered; the summary's counts and averages, a tie (4.25) read 4.3; exact keys and order; no secret; the same page for anyone; paging with `limit=2`; a hidden review as the cursor, reading the visible ones below it; a malformed, unknown or another branch's review as the cursor, 422 naming `cursor`.
- **Authorization** (`services/api/src/authz/decide.test.ts`): `storefront.public` allows anyone for an approved or restricted merchant's branch there when Studio decided; refuses anyone for each other status, a branch added since, and no branch.
- **Privacy matrix** (`tests/src/privacy/matrix.ts`, world in `world.ts`): the requests place's approved shop is published, with two planted purchases handed over and reviewed, one answered and one hidden, written as the commands write them; every role reads its storefront and reviews (200); the same merchant's second branch, suspended from S14, reads 200 (closed) for every role, and each storefront lists the other; the world's unpublished merchant's branch, its suspended branch, a competitor's and an unknown id answer 404 alike; the hidden review as a cursor 200, another branch's review as a cursor 422. Its sentinels: the published merchant's and its two branches' names visible to everyone in `getPublicStorefront` alone (`PUBLIC_STOREFRONT`), every other shop's never there; the visible review's id, text and response visible to everyone in `listStorefrontReviews` alone (`REVIEWS_IN_PUBLIC`) and to the buyer elsewhere; the hidden review's id and text to its buyer alone, and Studio's reason to no one; the purchases' ids, references, prices and the requests' budgets as before. Each planted purchase is on a day of its own, so its line's movements follow one another (`app.keep_branch_stock`, migration 0028).

## 5. Part 2: the branch photos' public copies (`api/st2-storefront-photos`)

ADR-056 (proposed, asked of the founder by decision card in the api thread on 16 December) approves the worker's removal of a branch photo's public copy; nothing in this part is merged before its answer, and with the second or third option the part changes as section 5.6 says.

### 5.1 Migration 0031 (`db/migrations/0031_branch_photo_copies.sql`)

- **`app.branch_photo_copy`,** the worker's record of a photo's public copy, one row per photo, made by the first derive: `photo_id` (the photo, `app.branch_photo`), `key` (drawn for its copies, `bpc_…`, so a public address never names the photo's own id, which the shop's forms use and the storefront never shows: T9), `made` (how many copies' numbers were taken, never lowered), `live` (the number whose copy is in the public bucket whole and may be named, or null), its `width` and `height` (both set with `live`, both null without), `updated_at`. A number is taken before its copy is put, so a removal knows every number a copy may sit at, and a URL never serves two pictures (ADR-046's versioned paths). Never deleted; `live` only at most `made`; the photo and the key never change.
- **`app.job.kind`** gains `branch_photo.derive` and `branch_photo.withdraw`. Expansion only (T59).

### 5.2 Shown

A photo is **shown** while it's attached (`detached_at` null) and its branch is published (`storefrontPublished`, the authorization module's, from the branch's facts: section 2). The reads ask it at read time, so a photo taken off leaves the page in the transaction that takes it off, whatever the worker has done; the worker asks it to decide what to make or remove.

### 5.3 The worker (`services/api/src/branch-photo-jobs.ts`)

- **`branch_photo.derive`:**
    1. a short transaction: the copy's row locked `FOR UPDATE`, the clock; a photo not shown is done (`not_shown`), its withdrawal queued if any number was taken (`withdrawn`); one with a live copy is done (`current`); otherwise the next number taken (`made + 1`; the row made with its key on the first);
    2. no transaction open (T24): the checked copy read from the private bucket, its checksum compared with the one the check recorded (only the bytes checked go public), one JPEG made (`services/api/src/media/fitted.ts`: upright and stripped already by the check, flattened on white, its longer side at most 1 200 pixels, never enlarged, quality 85, no metadata), put at `branch/<key>/<n>.jpg` with `PUBLIC_CACHE_CONTROL` (an hour);
    3. a short transaction under the row's lock: still shown and still at that number with no live copy: `live`, `width`, `height` recorded (`made`); otherwise the withdrawal queued (`withdrawn`), whose removal covers the number just put.
- **`branch_photo.withdraw`:**
    1. a short transaction under the row's lock: no row (nothing made: `none`), or shown again (`kept`); otherwise `live` cleared and `made` read;
    2. no transaction open: Storage removes `branch/<key>/<1..made>.jpg`; then done (`withdrawn`). The checked copy and the photo's record stay (F25; spec §19).
- **Queued** (`jobDue`, which makes a running one run again, so a change during a run is never lost):
    - by `updateBranch`'s photos (`services/api/src/photos.ts` `attachPhotos`): a derive for each photo attached, published or not (the job asks; a photo of a branch not published yet is done at once, and copied once Studio publishes it); a withdrawal for each photo taken off, always (a copy may be in flight; a withdrawal with no copy is done at once);
    - by `decideVerification`'s approval or restriction (`services/api/src/studio-verification.ts`): a derive for each attached photo of the merchant's branches published by it;
    - by the worker's hourly look (`ensureBranchPhotoCopies`, beside `ensureRetention`): a derive for each shown photo with no live copy and no dead derive, a withdrawal for each live copy no longer shown. It makes the copies of photos attached before this part (dev), and catches a branch that leaves publication by any later path.
- **Publication** is read through `services/api/src/storefront-facts.ts` (`branchLines`, `factsOf`, `publishedOf`, moved out of `storefront.ts` so the worker needn't load the routes), decided by the authorization module's `storefrontPublished` (T6).
- **Locks:** the jobs lock the copy's row alone, then their job's row, as the catalog's do; no command locks a copy, so T24's order gains nothing.
- **Failures:** a derive whose checked copy is missing, changed or unreadable fails as its own (`BranchPhotoFault`), and is dead after `MAX_ATTEMPTS`; the hourly look doesn't requeue a dead derive. Storage out of reach is never the job's own (./worker-loop.ts).

### 5.4 The reads

- **`getPublicStorefront`:** `photos` are the storefront's shown photos with a live copy, in their order, each `{ id, url, width, height }` with the copy's URL on the public bucket (`storage.publicUrl`) and the copy's size; a photo with no copy yet is left out, so an empty list still shows FQ19's labelled state. Nothing is signed, and nothing outside the database is asked in the transaction.
- **`getStorefrontPreview`** (M20) is unchanged: the shop reads every attached photo through a signed URL of its checked copy, published or not.
- **The projection and the scanner:** the public bucket's URL of a shown photo is whitelisted in `PublicStorefront.photos` for everyone; the privacy matrix plants a published branch's photo with a live copy, a photo taken off with a copy still live (a withdrawal not yet run) and an unpublished shop's photo, and the scanner fails on any of the last two's ids or URLs anywhere.

### 5.5 Tests

- **The jobs** (`tests/src/counter/storefront-photos.test.ts`, the fake Storage): a published branch's photo made once, at `branch/<key>/1.jpg`, upright, stripped, its longer side 1 200 pixels, `Cache-Control` an hour; again: `current`; an unpublished branch's or a branch added after Studio decided: nothing put; taken off, withdrawn: every number removed, the checked copy kept; taken off while the derive is putting (the put held): the derive queues the withdrawal, which removes the number put; a withdrawal while shown: kept; a changed or missing checked copy: the job's own failure, nothing put; the hourly look queues what's missing and skips a dead derive.
- **The commands:** `updateBranch` queues a derive for each new photo and a withdrawal for one taken off; an unpublished branch's derive is done with nothing made; `decideVerification`'s approval and restriction queue each published branch's photos, its other decisions none (`tests/src/pro/studio-verification.test.ts`).
- **The reads** (`tests/src/counter/storefront-photos.test.ts`): photos appear once made, in their order, with the copy's size, the same for everyone, with no id; a photo taken off leaves the page at once, before its withdrawal; the preview still signs every photo.
- **Privacy matrix:** as section 5.4.

### 5.6 If the founder answers otherwise

- **Ask before each removal:** the withdrawal is never queued by a command; a photo taken off leaves the page at once, and its copy stays public until the founder says yes in the api thread, when an `ops` script removes it.
- **No public copies:** this part is dropped; the public page signs its photos' checked copies for an hour each read, as the preview does, and the site's pages are rendered with them.

## 6. Part 1's reviews

Three fresh reviews of part 1's first commit (`1327b65`): general; privacy and security (the published rule, T7's identical 404, the whitelist, no buyer or day in a public review, the cursor); concurrency and consistency (the summary and the page at one read, the cursor across a hiding). No blocker; fixed in the second commit (section 4 of `docs/journal/api.md` lists each finding and its answer):

- the publication rule moved into the authorization module (`storefrontPublished`, given the branch's facts), for the reads, the other branches and the preview alike (T6);
- FQ88 (the coordinator's number) and its default: a branch added after Studio decided stays off the public page;
- the summary and the page in one statement; the page in its index's order, `listBranchReviews` too;
- one statement for every branch's standing and publication; the public read no longer reads the photos; it answers NOT_FOUND if the storefront isn't published when read again;
- the tests: the hidden cursor's page, a malformed cursor, a rounding tie, FQ88's branch; the matrix's published suspended branch for every role, a non-empty `other_branches`, the name sentinels narrowed to the shop it reads, the reviews' ids as sentinels, the planted request's zones as `createIntent` writes them. Two leaks planted for a moment in `storefront.ts` (the other branches by zone instead of merchant; the hidden reviews listed) were each caught by the matrix's scanner, then removed.

Answered, not changed: the response's time stays public (the contract's; section 3); a per-caller limit stays a follow-up (section 2); the planted purchases leave out the pickup attempt, the outbox events and the lapse job, which no read in the matrix shows.
