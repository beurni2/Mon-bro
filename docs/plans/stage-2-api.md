# Stage 2, api lane: Trouve-moi ça, reservation and pickup

Written on 10 December 2026 by the api thread, once every Stage 1 api slice had merged (the last, PR #78, as `35d7f8f`). The scope is `docs/MILESTONES.md`, Stage 2, "api": spec §4, §5, §14 and §20's reviews, with spec §17's support cases and §19's buyer support and request moderation in their first form. The spec's milestone 1 exit: "One buyer finds an item, reserves the last unit, collects it and sees a verified receipt." Gate A follows Stage 2. Each lane writes its own Stage 2 plan, `docs/plans/stage-2-<lane>.md`, and the api lane keeps the index, `docs/plans/stage-2.md`, as it kept Stage 1's. The app lane writes handoff 3 for all three lanes.

**Plan only.** No Stage 2 route, migration or contract change is built until the founder says to start Stage 2 (the coordinator's note, 2026-12-10). This plan, the index and FQ44 to FQ46 are what this PR adds.

**Who edits this file:** the api thread. The other lanes ask for changes through the coordinator, or under "Needs from the other lanes" in their own `docs/progress/<lane>.md` (ADR-037).

## 1. Where it starts

- **On `main`** (Stage 1; `docs/journal/api.md` section 1):
    - migrations 0001 to 0013: geography and the buyer's profile, the command path (receipts, audit and outbox events, T54), merchants, branches and staff grants with their capabilities (T20), uploads and the worker, verification, the catalog, the stock ledger (T22 to T24, ADR-040), staff invitations and feature switches (`app.feature_available`, `app.branch_suspended`);
    - every contract operation built (`services/api/src/routes.ts` `PLANNED` is empty): 55 operations and 139 schemas, Stage 0 and 1 only;
    - the privacy matrix and the leak scanner over all 55, with 15 of section 9's 18 roles active (`tests/src/privacy/matrix.ts`; the three `plan.*` roles wait for Stage 7);
    - `dev` deployed by `deploy-dev` on every merge, the Supabase probe green (68 checks), Ouagadougou open with its four zones, six fixture products.
- **The ledger's open point.** `StockMovement`'s description (`packages/contracts/src/schemas/stock.ts`) leaves to Stage 2 how a discrepancy or a count against promised units is recorded (spec §9, "Physical exceptions"). Slice 5 settles it before any unit can be promised.
- **What the other lanes asked for** (through the coordinator, 2026-12-10):
    - the app lane (`app/st2-plan`: `docs/plans/stage-2-app.md`, `docs/design/handoff-3/brief.md`) keeps this plan's order, with search (B05) after the handover (this plan's slice 7), typed (FQ14), and needs nine things in the contract, all in slice 2 (section 3, "The app lane's needs");
    - the web lane listed its Stage 2 states (S04, S05, W03) for handoff 3; slice 2 shapes the contract to them (section 3, "The web lane's states").
- **Owed from Stage 1:** the CI-configuration PR the reviews asked for (a check for duplicate ADR, FQ and limitation numbers; `.gitattributes` in `ci_config_guard.py`'s first guard; a test of `ops_steps.py`'s variables), under a freeze, before slice 2 (section 2, row 1c).

## 2. The slices, in order

One branch and one PR per slice, each from `main`, each through `CLAUDE.md`'s loop: the slice's plan in the PR, the tests first from the spec with fake clocks for everything timed, run against Postgres as each role of the privacy matrix, a general review and a privacy-and-security review (`docs/GITHUB.md` step 3), and the specialist reviews named below. A slice whose plan grows past one PR splits as Stage 1's slices 5 to 7 did, with its migration numbers moving up. "Freeze" marks a CI-configuration PR (T58).

The order is the one sent to the coordinator (2026-12-10), which the app lane kept: a request comes before an offer, an offer before a reservation, a reservation before its handover, and a handover before its review, which the public storefront shows.

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `api/st2-plan` | This plan; the index, `docs/plans/stage-2.md`; FQ44 to FQ46 | | Merged |
| 1c | `api/st1-ci-checks` | **Freeze.** Stage 1's owed CI checks (section 1) | Slice 1 | Merged |
| 2 | `api/st2-contract` | **Every Stage 2 operation in the contract, with the mock's examples** (section 3) | The founder's word to start Stage 2 | Merged; Studio's smoke tests green; the app and web lanes told |
| 3 | `api/st2-requests` | **Requests, their revisions and dispatch; Demandes** (section 4): migration 0014 | Slice 2 | The routes green on `dev`; the app lane told |
| 4 | `api/st2-offers` | **Offers, threads and matches** (section 5): migration 0015 | Slice 3 | The routes green on `dev`; the app lane told |
| 5k | `api/st2-pickup-key` | **`ops keys` stages a missing key alone,** without rotating the others; then `ops keys --add PICKUP_KEY` once from `main` (section 6) | Slice 4 | `PICKUP_KEY` staged on `monbro-api-dev` |
| 5 | `api/st2-reservations` | **Reservations and the pickup credential** (section 6): migration 0016 | Slices 4 and 5k | The routes green on `dev`; A05 and A08; the app lane told |
| 6 | `api/st2-handover` | **Redemption, receipts, reviews and Espace Pro's counts** (section 7): migration 0017 | Slice 5; FQ44 and FQ46's answers or defaults | The routes green on `dev`; A10; the app lane told |
| 7 | `api/st2-search` | **Global search and the public storefront** (section 8): migration 0018; ADR-041 if it keeps `app.fold` | Slice 6 | The routes green on `dev`; the app and web lanes told |
| 8 | `api/st2-support` | **Support cases, Studio's S04 and S05, and A14's rest** (section 9): migration 0019 | Slice 6 | The routes green on `dev`; A14; the app and web lanes told; Gate A's report can start |

After slice 8 the api lane assembles Gate A's report with the other lanes' parts (the index, section 4).

## 3. Slice 2, the contract (`api/st2-contract`)

Every Stage 2 operation, before any route, so that the app and web lanes build on the mock at once, as Stage 1's contract slice did. The spec's paths where spec §28 gives them (`/v1/intents`, `/v1/reservations`, `/v1/purchases/{id}/redeem`); the names below are working names, which the slice settles. If its review finds one PR too large, it splits at "Support and Studio", which the app needs last.

- **Requests (the buyer):** `createIntent` (`POST /v1/intents`), `getIntent`, `listMyIntents`, `updateIntent` (`PATCH /v1/intents/{id}` with `If-Match`), `renewIntent`, `closeIntent`.
- **Demandes (Espace Pro):** `listLeads` and `getLead` per branch (the shop's projection of a request), `reportIntent`.
- **Offers and matches:** `createOffer` (`POST /v1/intents/{id}/offers`), `reviseOffer`, `withdrawOffer`, `getOffer` (the buyer's and the offering branch's projections), `declineOffer`, `listIntentMatches` (`GET /v1/intents/{id}/matches`: typed, private offers only in Stage 2; retail quotes join in Stage 3 and Plans d'offre in Stage 6).
- **Threads:** `listThreadMessages`, `sendThreadMessage` (with a client delivery id), `reportThreadMessage`.
- **Reservations and purchases:** `createReservation` (`POST /v1/reservations`), `getReservation`, `listMyReservations`, `cancelReservation`, `getPickupCode`, `reissuePickupCode`; Espace Pro's `listBranchReservations` (M12), `findBranchPurchase` (by the reference the buyer shows, never the code), `listBranchPurchases` (M16), `redeemPurchase` (`POST /v1/purchases/{id}/redeem`); the buyer's `getPurchase` (with its receipt) and `listMyPurchases`; `createReview`; `getBranchDashboard` (M04).
- **Search and the storefront:** `search` (B05), `getPublicStorefront` (W03 and B31, by `public_id`), `listStorefrontReviews`.
- **Support and Studio:** the buyer's `createSupportCase`, `listMySupportCases`, `getSupportCase`, `addSupportCaseMessage`; Studio's `searchStudioAccounts`, `openStudioAccount`, `revokeStudioAccountSessions`, `listStudioSupportCases`, `getStudioSupportCase`, `updateStudioSupportCase`, `hideStudioReview`, `listStudioIntentReports`, `getStudioIntent`, `decideStudioIntentReport`; `StudioOverview`'s queues gain `support_cases` and `intent_reports`.
- **Upload purposes:** `request_photo` and `case_evidence`, the buyer's own (no `merchant_id`), and `offer_photo`, the merchant's; all three stay private and are read only through short-lived URLs issued after the authorization check, for that reader and that object (T14; ADR-010). The worker re-encodes each image and strips its metadata and location before anyone else can read it, as for 5v's documents (spec §4).
- **Error codes,** each with its message in `packages/contracts/strings/shared.errors.json`: likely `INTENT_EXPIRED` (renew first), `OFFER_STALE` (the offer's version or its request's revision moved, or it expired: review it again), `BALANCE_CHANGED` (the amount to collect isn't the one the cashier confirmed), `PURCHASE_ON_HOLD` (a case holds it). `STOCK_CONFLICT` keeps `available`. A wrong pickup code needs one neutral code, the same for a wrong, expired or replaced code (T25); a purchase at another branch answers NOT_FOUND (T7). The slice names the final list.
- **Conventions on every Stage 2 answer:** `server_time` on every timed read (a request's expiry, an offer's validity, a reservation's deadline, a code's expiry), and every countdown runs from it (T1); cursor pagination with a stable id tie-break (spec §28); a pickup code only in `getPickupCode`'s answer, never in a list, a receipt, an idempotency record or a log (T13).
- **The app lane's needs** (relayed 2026-12-10), each where it lands:
    1. upload purposes for a request's reference photo and an offer's photos, re-encoded and stripped (above);
    2. the request's owner reads `max_total_xof`, a shop's lead never does (T8); an offer above it gets the same neutral answer as any other; `updateIntent` says which offers need reconfirmation (spec §28);
    3. `server_time` on every timed read (above);
    4. the pickup code read on its own, never in a list (T13), and a reissue that invalidates the old one;
    5. thread messages with a client delivery id, so that a retried send returns the same message (T10);
    6. `redeemPurchase` takes the expected balance and the counter receipt's reference, and answers an explicit retry or conflict; a branch's own purchases listable by its staff without the code (M12, M16, M17);
    7. M04's counts for the active branch (pickups due, exceptions, unanswered leads); B04's "pickup due" from `listMyReservations`;
    8. B31 reads the same `PublicStorefront` projection as W03 (T9);
    9. one review per purchase; support cases with a purchase's reference, evidence uploads and a timeline.

    No push in Expo Go before Stage 5: every event goes to the outbox, and the app refreshes on focus (FQ12).
- **The web lane's states** (relayed 2026-12-10), which the Studio and public schemas serve:
    - S04: accounts found by a phone number's last digits or a reference, masked (T13), with "no account" distinct from an empty queue; the access reason, linked to a case, recorded before an account opens; the account still masked, with its allowed actions; a recovery (a lost or recycled number: the old sessions revoked) or a deletion request, with reason and outcome. In Stage 2 Studio records both requests and can revoke an account's sessions; restoring access to payment history and processing a deletion come with spec §32 in Stage 8, and Stage 2 has no payment history yet;
    - S05: the queue of reported requests, with no budget in any of it (T8); one request with its decision, its reason and its effect on offers and threads (spec §19);
    - W03: the branch's verified details, hours, address and landmark, photos and verified-purchase reviews (FQ44); fresh prices and Plans d'offre come with Stages 3 and 6, so their sections are empty until then; restricted or closed (a suspended branch reads closed, as in Stage 1); an unknown or unpublished link answers exactly as a missing one (T7, T16).
- **Tests:** the contract's own, the mock's, `openapi:check`, and `web-smoke` before pushing (Stage 1 plan, R4).

## 4. Slice 3, requests, revisions and dispatch (`api/st2-requests`)

- **Routes:** the buyer's request operations and Espace Pro's Demandes (section 3).
- **Migration 0014:** `intent` (the buyer, the private `max_total_xof`, status, version, expiry), `intent_revision` (the category, description, quantity, condition, hard requirements, accepted alternatives, photos, as of each material edit), `intent_zone` (the zones snapshotted at publication and each expansion), `intent_dispatch` (unique per request and branch), `category_schema` (each category's requirement fields, versioned; on `dev`, the specs' fixtures' categories only, FQ20), and the reports' table for slice 8.
- **The rules, tested first:**
    - publishing needs an account (T19), a category, a description, a whole positive `max_total_xof`, a quantity (1 by default), a condition and at least one active zone (spec §4); the request snapshots its revision, zones and expiry, seven days by default (FQ25);
    - dispatch reaches each eligible branch once (unique request and branch): a verified merchant whose permitted activities include answering requests, a branch in one of the request's zones that sells its category, and `requests` available there (`app.feature_available`, T6); computed in the publishing command's transaction, with no external call;
    - T8: `max_total_xof` is in the owner's projection only. The lead's projection is a whitelist with no budget, phone or private note; a test plants a budget and a phone as sentinels and the scanner finds neither in any shop's answer, log or outbox event;
    - T26: a material edit (product, quantity, condition, requirements) makes a new revision and marks the older revision's offers "À reconfirmer"; changing the budget makes no revision and tells no shop (the lead's projection is byte for byte the same before and after, `server_time` aside); `If-Match` refuses a stale version (VERSION_CONFLICT), so two devices can't replace each other's edits;
    - A02: adding zones dispatches only to branches newly eligible, once; the buyer's Mes zones changing touches no request (T17);
    - expiry is read at read time from the database's clock (T1); an expired request leaves every queue and is routed again only on `renewIntent`, which gives fresh dates and rechecks eligibility (T26; A05's first half);
    - a request's visible text isn't refused for looking like contact details: spec §4 asks for a warning, which the app gives from `@monbro/domain`'s detector before publishing (T14);
    - A14 in part: a request keeps its snapshot when one of its zones is archived; no new dispatch reaches an archived zone or a suspended branch, and the buyer is offered replacement zones (B08, as Stage 1's archived zones on `Me`).
- **Privacy matrix:** the request's owner, another buyer, an eligible branch's staff by role (the sales clerk, the manager, the owner), a branch not dispatched, a competing branch that was, a cashier, a revoked grant, a suspended branch, a guest, each Studio role (who never sees the budget either: T8 names only the owner and the server's matching).

## 5. Slice 4, offers, threads and matches (`api/st2-offers`)

- **Routes:** offers, matches and threads (section 3).
- **Migration 0015:** `offer` (one branch, one request), `offer_version` (the request revision it answers, the exact variant, quantity, unit price, mandatory charges and the total for the requested quantity, condition, warranty, photos, validity; "Alternative" with the changed specification when it isn't the requested product), `thread` (unique per request and branch), `message` (author, time, text, unique delivery id per thread and author).
- **The rules, tested first:**
    - an offer comes from a dispatched branch's staff with `answer_requests` (T20), for its request's current revision, from a variant with free stock at that branch; a stale revision or an undispatched branch is refused (spec §28), and the refusal says nothing about the request's budget;
    - T8: an offer above the budget is acknowledged in exactly the same words, status and shape as one within it, and left out of the buyer's matches and of "Offres reçues"; the shop's view of its offer never says whether the buyer saw it; lowering the budget recomputes the matches at read time and tells no shop;
    - T27: an edit makes a new version, and only the version the buyer reviews can be reserved ("Vérifier la nouvelle offre"); an expired or stale offer stays readable, its action disabled;
    - T28 and spec §5's order: matches are computed on each read, never stored in Stage 2 (spec §31's match keys come with Stage 3's alerts and Stage 5's push): access and supply, then geography and identity (an "Alternative" only when the request accepts alternatives), then specifications and money; sorted by comparable total or recency, then id;
    - T10, A03: a competing branch can't open another's offer, thread or photo (NOT_FOUND, T7); a thread is read and written only by the request's owner and that branch's authorized staff, checked on every read and write; a retried send with the same delivery id returns the same message;
    - A04: after a material edit, the earlier revision's offers show "À reconfirmer" and can't be reserved until reconfirmed.
- **Privacy matrix:** as slice 3's, with the competing branch that made its own offer, and the thread's photos and messages planted as sentinels for every other audience.

## 6. Slice 5, reservations and the pickup credential (`api/st2-reservations`)

- **First, slice 5k:** the pickup code's digest and its encrypted copy (T13) need a server key of their own, `PICKUP_KEY`, so that rotating the sign-in's keys never voids a code. `ops keys` signs everyone out when it runs again (`tools/ops/src/run.ts`), so 5k teaches it to stage one missing key alone, tested on fakes, and runs it once from `main`. If `ops.yml`'s `keys` job can't carry the argument, that part is a freeze PR. The API refuses to start without the key, so the key is staged before slice 5 merges.
- **Routes:** reservations, the pickup code and M12 (section 3).
- **Migration 0016:** `reservation` (the offer version reserved, the snapshots of product, price, total, branch and disclosures, the deadline), `purchase` (its state and the amount to collect at the counter), `pickup_credential` (a keyed digest, a separately encrypted copy, its expiry, replaced on reissue), and the stock reasons `reserve` and `release`, which move free to reserved and back (spec §9).
- **The rules, tested first:**
    - T23: one transaction rechecks the offer's version, price, branch, zone rules, expiry and free stock, allocates, snapshots, creates the reservation and its purchase and issues one credential; "À payer au retrait"; nothing upfront;
    - A08 and T24: two buyers reserving the last unit under compatible offers, on real concurrent connections: one succeeds, the other gets STOCK_CONFLICT with what is still available; locks in T24's order (the variant, the branch's stock line, then the reservation);
    - the deadline: 24 hours after reserving (FQ25), snapshotted; if it falls outside the branch's hours, it moves to the close of the branch's next opening period, and the buyer sees that before reserving (spec §14; this plan's reading, flagged in the PR);
    - A05: a release returns the unit once, whether the buyer cancels, the deadline passes (at read time, and the worker's sweep keyed by reservation), or a case resolves it, in any order and at once; the request can be resumed only if it's still valid, otherwise only after `renewIntent`;
    - T13: the code is shown only through `getPickupCode`, to its buyer, on any of their devices, with `Cache-Control: no-store`; a reissue is audited, throttled and voids the old code; no code in a list, a receipt, an idempotency record, an outbox event or a log (the scanner plants one);
    - FQ45: a shop can't cancel a buyer's reservation before its deadline (the default); M12 lists the branch's reservations without codes or phone numbers, and a release from M12 acts only on a lapsed one;
    - spec §9's physical exceptions: a discrepancy or a count that would take free stock below the units promised records the movement against free stock only, pauses new reservations of that line, and opens an operations exception for the promises it touches; nothing is cancelled silently;
    - A01's API part: reserving needs an account (T19) and rechecks branch and stock at that moment; the reservable retail quote that completes A01 comes with Stage 3.
- **Reviews:** money and concurrency, besides the two every slice has.
- **Privacy matrix:** the buyer, another buyer, the branch's cashier and sales clerk, another branch's cashier, a competing branch, a suspended branch, a guest, each Studio role.

## 7. Slice 6, redemption, receipts, reviews and Espace Pro's counts (`api/st2-handover`)

- **Routes:** `redeemPurchase`, `findBranchPurchase`, `listBranchPurchases`, `getPurchase`, `listMyPurchases`, `createReview`, `getBranchDashboard` (section 3).
- **Migration 0017:** the redemption (once per purchase), the receipt (immutable: product, variant, branch, paid at the counter, paid through the partner, outstanding, the handover's time), the review (unique per purchase), and pickup-code attempts for the throttle.
- **The rules, tested first:**
    - T25, A10: only a session with `confirm_pickups` at the purchase's branch redeems (the cashier or the owner; FQ35's default gives the manager none); the server checks the code, the branch, the expiry, any hold and the purchase's state, then records redemption, fulfilment, the stock's handover movement and the sale in one transaction; a repeat returns the recorded receipt; a wrong code, an expired one or a replaced one completes nothing and says nothing about any buyer, and another branch's cashier gets NOT_FOUND;
    - the expected balance: when the amount to collect isn't the one the cashier confirmed, nothing is recorded (BALANCE_CHANGED); a counter receipt's reference is taken when money is due;
    - a timeout at the counter leaves the purchase open, and the app reads its state again before showing any action; nothing is handed over on an unconfirmed code (spec §14);
    - attempts are throttled per purchase and per session, and audited (RATE_LIMITED);
    - the handover closes the request as fulfilled (spec §4);
    - one review per completed purchase, by its buyer (spec §26); what's public is FQ44's default;
    - FQ46: a reservation made before its branch's suspension can still be collected until its deadline (the default); nothing new starts there;
    - M04's counts (pickups due, exceptions, unanswered leads) are the active branch's, for the caller's capabilities there (T20).
- **Reviews:** money and concurrency (the handover's single transaction and its races with a release).
- **Privacy matrix:** as slice 5's, with the receipt planted for other audiences.

## 8. Slice 7, global search and the public storefront (`api/st2-search`)

- **Routes:** `search`, `getPublicStorefront`, `listStorefrontReviews` (section 3).
- **Migration 0018:** the search index over verified catalog entries and their aliases (spec §26's `alias`, which Stage 1 left out: `docs/plans/stage-1-catalog.md`), and over published storefronts in active zones.
- **Search:** Postgres full-text search with a French configuration (ADR-023), typed results (a catalog entry or a shop in the buyer's zones), and an empty answer that offers Trouve-moi ça with the words typed (B05). ADR-023 names the `unaccent` extension; the API already folds text its own way (`app.fold`, migration 0013), which needs no extension. The slice measures both on the fixtures and, if it keeps `app.fold`, writes ADR-041 and waits for the founder's answer before building on it. Requests and offers are never in the index. Every result is checked again at the action (spec §5).
- **The storefront:** the same `PublicStorefront` whitelist as M20's preview (T9), with verified-purchase reviews as FQ44 says; an unpublished or unknown `public_id` answers exactly as a missing one (T7, T16); restricted and closed as FQ42 and Stage 1 say.
- **Privacy matrix:** a guest, a buyer, the shop's own staff, a competitor, each Studio role; the scanner checks that no review carries a buyer's name, phone or purchase id.

## 9. Slice 8, support cases, Studio's S04 and S05, and A14's rest (`api/st2-support`)

- **Routes:** support and Studio (section 3).
- **Migration 0019:** `support_case` (its buyer, its reference, its kind: a purchase or reservation, a pickup problem, account access, a deletion request, a reported message; status, assignee), its timeline and evidence, Studio's access reasons, and moderation decisions on reported requests.
- **The rules, tested first:**
    - a case names a purchase, reservation or request of its buyer's own, or none (account access); its evidence uploads are private and read through short-lived URLs (T14);
    - a pickup problem opened before the handover puts the purchase on hold: redemption answers PURCHASE_ON_HOLD, and M16 shows "disputed" without the case's content (spec §14, §17);
    - T13: Studio finds accounts by a number's last digits or a reference and sees them masked; opening more needs a case and a recorded reason, audited; support never sees a budget (T8) nor a whole thread, only a reported message's snapshot;
    - recovery: Studio can revoke an account's sessions, with a case and a reason (spec §32); restoring payment history and deletion come in Stage 8;
    - S05: a reported request decided with a reason: dismissed, or removed from every branch's queue, its open offers suspended and its threads read-only; existing reservations and receipts kept (spec §19);
    - a review hidden by Studio with a reason stays recorded, and the shop can't remove it (spec §19);
    - A14: a zone deactivated or a branch suspended stops new requests, offers and reservations there, keeps every existing reservation, receipt, thread and case readable, and gives the buyer a way forward (replacement zones, a support case).
- **Privacy matrix:** the case's buyer, another buyer, the branch's staff, each Studio role separately (support masked, admin, finance).

## 10. Risks

| # | Risk | What it would cost | What this plan does |
|---|---|---|---|
| R1 | **The budget through a side channel:** a different acknowledgement, status, count, order or error for an offer above it | A shop learns a buyer's ceiling (T8), Mon Bro's first promise broken | Projection equality tests (an offer above and one within the budget give the shop identical answers, `server_time` aside); budget changes leave the lead byte for byte the same; no "seen" state; the scanner's budget sentinel in every shop's answer, log and outbox event |
| R2 | **A pickup code that leaks or can be guessed** | A unit handed to the wrong person | Its own key (slice 5k); a keyed digest and an encrypted copy (T13); read in one operation only, `no-store`; throttled per purchase and session; never in a receipt, an idempotency record or a log |
| R3 | **The last unit and the release:** a race between reserving, cancelling, the deadline's sweep and the handover | A unit promised twice, or released twice | T24's lock order, written once; race tests on real connections against Postgres 17.11; state guards on every counter; a money and concurrency review on slices 5 and 6 |
| R4 | **Time:** seven days, offer validity, 24 hours, a code's expiry | An expired offer reserved, or a valid one refused | Every check reads the database's clock after the locks (T1); fake clocks in every test; `server_time` on every timed answer; `dev`'s clock is 696 s ahead, and nobody moves it without the founder's yes |
| R5 | **The contract's size** (about 45 operations at once) | A long review, or churn for the other lanes | One contract PR before any route, split at "Support and Studio" if the review asks; later changes additive, and the other lanes told first |
| R6 | **Search reaching private data** | A request or a shop's private text found by anyone | Only verified catalog entries and published storefronts in the index; never requests, offers, threads or phones; results rechecked at the action |
| R7 | **Studio's access to private data** (S04, S05) | Support reading what a case doesn't need | Masked by default, a case and a reason before more, audited; no budget for anyone in Studio; a reported message's snapshot, never the thread |
| R8 | **The privacy matrix's run time** (about 4 minutes for 55 operations; about 100 after Stage 2) | `ci` slower for every lane | Measure on each slice; if `ci` passes about 12 minutes, shard the privacy run in a CI-configuration PR under a freeze |
| R9 | **The pickup key on `dev`** | The API won't start after slice 5's deploy | Slice 5k stages `PICKUP_KEY` before slice 5 merges; `deploy-dev`'s health check catches it otherwise |
| R10 | **A message to a real person** | An SMS or push to someone outside the project | None in Stage 2 (push is Stage 5, FQ12); outbox events only; on `dev`, synthetic fixtures and the founder's test numbers (T60) |
| R11 | **A product question inside a slice** | A slice stops | `docs/QUESTIONS.md` first, FQ44 to FQ46 now, and the safest reversible reading built |

## 11. Questions for the founder

Three new ones, in `docs/QUESTIONS.md`, each with a default that stands until answered:
- **FQ44.** What a review shows on the public storefront (W03, B31). Default: a rating from 1 to 5 and an optional short text, no buyer's name, "Achat vérifié" with the month of the purchase; Studio can hide one with a reason; the shop can't remove one.
- **FQ45.** Whether a shop may cancel a buyer's ordinary reservation before its deadline. Default: no; the buyer cancels, the deadline lapses it, or a support case resolves it.
- **FQ46.** Whether a reservation made before its branch's suspension can still be collected. Default: yes, until its deadline; nothing new starts at that branch.

Also flagged here, not new questions: FQ35's default gives a manager no `confirm_pickups`, so the counter is the cashier's or the owner's; FQ25's values (seven days, 24 hours) are snapshotted per transaction.

## 12. What's needed from the founder

1. **This plan and FQ44 to FQ46**, through this PR; the defaults stand meanwhile.
2. **The word to start Stage 2.** Nothing in this plan is built before it.
3. **ADR-041,** only if the search slice keeps `app.fold`: an answer in that PR.
4. **Gate A's walkthrough on `dev` needs four people:** Ben, a second buyer, two shops, and a cashier. Slice 8's PR proposes how (more test numbers in `DEV_TEST_CODES`, or synthetic shops seeded on `dev`), with exact steps. How many numbers `DEV_TEST_CODES` holds now (not the numbers) would help.
5. Nothing else in GitHub, Fly, Expo or Apple: `PICKUP_KEY` is made and staged by `ops`, never typed by anyone.

## 13. Design handoff

None from this lane. Handoff 3 is the app lane's (`docs/design/handoff-3/brief.md` on `app/st2-plan`), for all three lanes, with the web lane's S04, S05 and W03 states.
