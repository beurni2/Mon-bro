# Stage 2, slice 6, part 2: reviews and Espace Pro's counts (`api/st2-reviews`)

The api lane's slice 6, part 2 (`docs/plans/stage-2-api.md` section 9; `docs/plans/stage-2-handover.md` sections 1 and 8, part 1 merged as PR #170). Sources: spec §20 ("Review eligibility follows completed verified handover. Allow one review per purchase, a merchant response and a report/appeal path. Keep price compliance, accuracy, availability, service and collection experience separately attributable. Merchant staff cannot delete an unfavorable review."), §14 (the buyer "may review the purchase"), §18 (M04); ux B24, M04; T1, T7, T8, T9, T13, T20, T46, T54, T59, T65; FQ35, FQ44, FQ69, FQ70. Its five operations were declared in the contract's part 3 (PR #95) and are planned in `services/api/src/routes.ts`. The public storefront's reviews (`listStorefrontReviews`, W03, B31) are slice 7's; Studio's decision on a reported review (S04 / Avis signalés) is slice 8's.

## 1. Migration 0030 (`db/migrations/0030_reviews.sql`), expansion only (T59)

- **`app.review`**, one per purchase (unique), by its buyer, at its branch: the five ratings, each from 1 to 5, kept apart; an optional text; "Achat vérifié"'s month (`purchase_month`, `YYYY-MM`: the handover's month in the branch's locality's time, written once from the redemption, so no reader ever sees a day); when it was written; `hidden_at` and `hidden_reason`, both null until slice 8's Studio decision sets both. At commit (`app.check_review`): its purchase has a redemption, its buyer is the reservation's, its branch the reservation's, its month the redemption's, and it was written at or after the handover. Never deleted or truncated; only the hidden pair may change once, from null (slice 8), never back; the rest never changes (`review_kept`).
- **`app.review_response`**, the branch's one public response (unique per review): its text, who wrote it (the staff account and the grant that allowed it, never shown), when. Never changed. A trigger refuses a response to a hidden review, or one by a grant that isn't the review's branch's owner or manager, current when written.
- **`app.review_report`**, a branch's report to Studio: the review, the branch, the staff account and grant, the reason (`ReportReason`), an optional note, when; `decided_at` null until slice 8. One undecided report per review and branch (a partial unique index). Never deleted; never changed but its decision (slice 8).
- **Events, ids only (T46):** `review.created` (the review, its purchase, its branch), `review.responded`, `review.reported`.

## 2. The API (`services/api/src/reviews.ts`; `purchases.ts` and a dashboard)

- **`createReview`** (B24): `reservation.own` for the purchase's buyer (anyone else NOT_FOUND, T7), then the key; under the purchase's lock and the clock after it: a purchase not handed over, or one already reviewed, STATE_CONFLICT; a text holding a phone number, INVALID_REQUEST naming `text` (`@monbro/domain/text` `holdsPhoneNumber`, T13); else the review, its event, and `MyReview` as the receipt (T54). A retry with the key answers it.
- **`getPurchase`, `listMyPurchases`:** `review` (`MyReview`) once written; `reviewable` true when handed over and not yet reviewed.
- **`listBranchReviews`** (the branch's own reviews): `branch.capability` with `manage_branches` (the owner, a manager there: FQ70), so other staff there get FORBIDDEN and anyone else NOT_FOUND. Every review of the branch, hidden ones too, with its response, `hidden` and `reported` (the branch's undecided report); the newest first, then id, paged as M12 is; never the buyer, the purchase, the reservation or any time but the month and the response's (FQ44).
- **`respondToReview`:** the same policy; a review not of this branch NOT_FOUND (T7); then the key; under the review's lock: already answered, or hidden, STATE_CONFLICT; a phone number in the text, INVALID_REQUEST naming `text`; else the response and `BranchReview` as the receipt.
- **`reportReview`:** the same policy and lookup; then the key; under the review's lock, the branch's undecided report if there is one (reporting again changes nothing: its receipt answers), else a new one; `ReportReceipt`. It stays public until Studio decides (slice 8); its author isn't told.
- **`getBranchDashboard`** (M04): `branch.read` (any staff of the branch; anyone else NOT_FOUND), then each count only for a capability the caller holds there (T20), absent otherwise:
    - `pickups_due`, `on_hold` (`confirm_pickups`): the branch's purchases ready now (reserved, not held, before the deadline: `listBranchPurchases`' `ready` view) and held (its `on_hold` view), by the same reading, at the clock of the read (T1);
    - `stock_exceptions` (`adjust_stock`): the branch's lines with an open exception (spec §9; slice 5's part 2);
    - `unanswered_leads` (`answer_requests`): the requests the eligibility predicate admits the branch to now (`authz/eligibility.ts` `admittedIntents`, T65) on which it has sent no offer;
    - `offers_to_reconfirm` (`answer_requests`): its offers that read `to_reconfirm` (`offer-states.ts`, T26).
  Counts only, naming no buyer (T8, T13).

## 3. Readings, flagged in the PR

- **The month** is the handover's, the moment the purchase completed, in the locality's time zone (`Africa/Ouagadougou`, the only one the database allows).
- **"Without the branch's offer"** (`unanswered_leads`): no offer from this branch on the request at all; a withdrawn or expired one counts as answered, as M05 shows its state.
- **A second report** while the first is undecided answers the first report's receipt; after Studio decides (slice 8), a report opens a new one.
- **Text:** the review's and the response's refuse phone numbers (the contract says so); neither is reviewed by Studio before it's public (FQ44's default: public at once).
- No new FQ or ADR expected.

## 4. Tests, first (`tests/src/counter/reviews.test.ts`, `tests/src/counter/dashboard.test.ts`)

- spec §20: a review only by the buyer, once handed over (ready, cancelled and another buyer's refused), once per purchase (two keys at once: one review, one STATE_CONFLICT), five ratings apart, a phone number refused; `MyReview` and the purchase's `review` and `reviewable`; the month and never a day.
- FQ70: listing, responding and reporting by the owner and a manager; a clerk, a cashier and finance staff FORBIDDEN; another merchant's staff and the buyer NOT_FOUND; a review of another branch NOT_FOUND; one response (a second STATE_CONFLICT), none to a hidden review; a report kept, the second answering the first; nothing a shop does edits or removes a review.
- M04: each count for each role (the owner all five, a cashier the pickups alone, a clerk the leads and offers, a manager stock and leads); each count moving as its source moves (a reservation made, held and handed over; a discrepancy opened and covered; a lead admitted, offered on; an offer to reconfirm after a revision).
- The database: a review without a handover, of another buyer or branch, with another month; a response to a hidden review or by another branch's grant; every kept table refuses changes, deletes and truncation.

## 5. Audiences and the privacy matrix

- `MyReview` goes to `self`; `BranchReview`, `BranchReviewPage`, `BranchDashboard` and `ReportReceipt` to `branch`: their whitelists in `services/api/src/authz/projections.ts` and the scanner's copy (T9). No buyer, purchase, reservation or request id, no phone, no day.
- The matrix: a planted review of the world's handed purchase, its text a sentinel visible to `buyer.owner` and the branch's owner and manager alone; the five rows for each role, the second branch named, an unknown review and purchase.

## 6. Reviews

Three fresh reviews of the build: general; privacy and security (the buyer never named or guessable, FQ44's month, T7 by role, the dashboard's counts by capability); money and concurrency (one review per purchase, one response, the counts' reading at one clock).
