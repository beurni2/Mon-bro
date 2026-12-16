# Stage 2, slice 7: the public storefront (`api/st2-storefront`)

The api lane's slice 7 (`docs/plans/stage-2-api.md` section 10). Sources: spec §18 (a branch's public storefront; Studio's verification and restriction), §20 (reviews), §21 (closures and suspensions), §32 (public active storefronts); ux W03, B31, M20; ai §1.2 (no public merchant listings); T1, T6, T7, T9, T16, T65; FQ19, FQ42, FQ44. Its two operations were declared in the contract's part 3 (PR #95) and planned in `services/api/src/routes.ts`. W03 is the web lane's (`docs/plans/stage-2-web.md`, slice 5, built on the mock as PR #106); B31 is the app lane's.

## 1. Two PRs

- **Part 1, this PR (`api/st2-storefront`):** the two public reads, the authorization module's decision for them, and the privacy matrix's rows. No migration and no contract change. A public storefront's `photos` is empty, FQ19's labelled missing-photo state, until part 2.
- **Part 2 (`api/st2-storefront-photos`):** the branch photos' public derivatives (section 5). It needs a migration (0031), two worker jobs and an ADR, because it removes stored objects automatically (a photo taken off, a merchant no longer published), which `CLAUDE.md` puts on the ask-first list and ADR-046 approved for the catalog's images alone.

The split keeps part 1 small and lets the web lane read W03 on `dev` now; part 2's photos then appear on W03 and B31 without a contract change.

## 2. The API (`services/api/src/storefront.ts`)

- **`storefront.public`,** a new request in the authorization module (`services/api/src/authz/decide.ts`), the journal's follow-up "a `public.read` decision": allowed for anyone, signed in or not, when the branch's merchant is published, NOT_FOUND otherwise. It's decided before the guest refusal, so a session changes nothing (T16). A storefront is published once its merchant's verification is approved or restricted (spec §18, §32); before that, and after a refusal, it's missing to everyone, its own staff included (they read M20's preview), the same answer as a `public_id` nobody holds (T7).
- **`getPublicStorefront`** (W03, B31): the same `PublicStorefront` as M20's preview, from one function (`storefrontOf`, moved from `pro.ts` with `getStorefrontPreview`), so the two can't disagree on a field (T9); its `photos` empty (part 1); the merchant's other branches, each with its public id, name, zone and standing, ordered by name (French collation), then public id; and `server_time` (T1). No registered product, stock or price (ai §1.2); no member of staff, phone, document or private id (T9, T16).
- **Standing** (FQ42): `closed` when the branch's zone or locality is closed or the branch or its merchant is suspended (every feature switched off from S14, `app.branch_suspended`), `restricted` when its merchant's verification is, `verified` otherwise. A closed branch stays published, so a link to it still explains it (the contract's description; FQ42's default words, the app's and W03's).
- **`listStorefrontReviews`** (W03, B31; spec §20; FQ44): the branch's reviews Studio hasn't hidden (FQ44's default: public at once), as `review-reads.ts` projects them for everyone (`publicReviewOf`, which the buyer's and the branch's projections now spread): the five ratings, the text, the purchase's month and the branch's response with its time; never the buyer, the purchase, its price, the review's own time or a day. Newest month first, then by id, both descending, as the branch's own list orders them (never by the instant written, FQ44). Paged by a review of the branch's as the cursor, a hidden one included, so a review Studio hides between two pages leaves the paging whole; any other cursor (malformed, unknown, another branch's) INVALID_REQUEST naming `cursor`, judged after the storefront, so an unpublished one answers NOT_FOUND first (T7). Its summary, as of the read: the visible reviews counted and each rating's average to one decimal (`round(avg::numeric, 1)`, half away from zero), absent with none.
- **`getStorefrontPreview`** moves to `storefront.ts` unchanged.
- **No per-caller limit.** Both are public reads like the catalog's (`searchCatalog`, `getCatalogEntry`), which take none; `docs/TECH-DESIGN.md` section 6 names rate limits on sign-in codes, pickup attempts, price inquiries and thread messages only. The site renders W03 on its server, so every guest's read reaches the API from the site's one address: a limit per address would limit the site, and one per guest would need the site to forward the guest's address under a credential of its own. Neither is part 1's, so this departs from `docs/plans/stage-2-read-limits.md` section 1, which expected one here from Fly's proxy address: the catalog's public reads and these two stay unlimited per caller, as they are today, and a per-caller limit for public reads is a follow-up before `prod` (at Fly's edge, or from an address the site forwards under its own credential), flagged in the PR.

## 3. Readings, flagged in the PR

- **Published** follows the merchant's verification, never a branch's own state: a merchant's branches are published together (spec §18 verifies the merchant), and `other_branches` lists them all, each with its standing.
- **A restricted merchant's storefront is public,** with `restricted` (FQ42's default); a rejected or unreviewed one's isn't.
- **A suspended branch reads `closed`,** never missing, as a closed zone does (spec §21; the contract).
- **The summary counts only visible reviews**; a hidden one leaves its averages.
- **Rounding:** half away from zero, one decimal (Postgres `numeric` rounding).

## 4. Tests

- **Route tests** (`tests/src/counter/storefront.test.ts`):
    - a published storefront reads the same for a guest, the buyer, the owner, a competitor and Studio; it equals the preview's storefront with `photos: []`, with `server_time` at the server's clock, and carries no photo id, merchant, branch or owner id, phone or private bucket;
    - draft, submitted, needs-information and rejected merchants: 404, the same body as an unknown id's, for a guest, the owner and a manager, on both reads, with or without a cursor; restricted reads 200;
    - standing and the other branches: a second branch in another zone; verified, then restricted; a suspended branch reads closed;
    - reviews: an empty page; three handed purchases reviewed, one a month later, one hidden by Studio, one answered; the summary's counts and averages; exact keys and order; no secret; the same page for anyone; paging with `limit=2`; a hidden review as the cursor; an unknown or another branch's review as the cursor, 422 naming `cursor`.
- **Authorization** (`services/api/src/authz/decide.test.ts`): `storefront.public` allows anyone when published, refuses anyone otherwise.
- **Privacy matrix** (`tests/src/privacy/matrix.ts`, world in `world.ts`): the requests place's approved shop is published, with two planted purchases handed over and reviewed, one answered and one hidden, written as the commands write them; every role reads its storefront and reviews (200); the world's unpublished merchant's branch, its suspended branch, a competitor's and an unknown id answer 404 alike; the hidden review as a cursor 200, another branch's review as a cursor 422. Its sentinels: the merchant's and branch's names visible to everyone in `getPublicStorefront` alone (`PUBLIC_STOREFRONT`); the visible review's text and the response visible to everyone in `listStorefrontReviews` alone (`REVIEWS_IN_PUBLIC`) and to the buyer elsewhere; the hidden review's text to its buyer alone, and Studio's reason to no one; the purchases' ids, references, prices and the requests' budgets as before. Each planted purchase is on a day of its own, so its line's movements follow one another (`app.keep_branch_stock`, migration 0028).

## 5. Part 2: the branch photos' public derivatives (`api/st2-storefront-photos`)

- **Migration 0031:** each attached branch photo's public derivatives (sizes and paths, versioned per photo), made only while its merchant is published; `app.job.kind` gains `branch_photo.derive` and `branch_photo.withdraw`.
- **The worker,** as ADR-046's catalog pipeline does: derive from the checked copy's recorded bytes, put with an hour's `Cache-Control`, record while the claim holds; withdraw (never dead) when the photo is taken off or the merchant leaves publication (restricted stays published).
- **The reads:** `getPublicStorefront`'s `photos` become the derivatives' public URLs on the storage host slice 2p named, the one the site's `img-src` gains (the web plan's slice 5); a photo without derivatives yet is left out.
- **An ADR first** (its number from the coordinator), answered by the founder before it's built: the automated removal of a branch photo's public copies, the same kind of removal ADR-046 approved for catalog images.

## 6. Reviews

Three fresh reviews of part 1: general; privacy and security (the published rule, T7's identical 404, the whitelist, no buyer or day in a public review, the cursor); money and concurrency (the summary and the page at one read, the cursor across a hiding).
