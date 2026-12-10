# Stage 2, api lane: Trouve-moi ça, reservation and pickup

Written on 10 December 2026 by the api thread, once every Stage 1 api slice had merged (the last, PR #78, as `35d7f8f`). The scope is `docs/MILESTONES.md`, Stage 2, "api": spec §4, §5, §14 and §20's reviews, with spec §17's support cases and §19's buyer support and request moderation in their first form. The spec's milestone 1 exit: "One buyer finds an item, reserves the last unit, collects it and sees a verified receipt." Gate A follows Stage 2. Each lane writes its own Stage 2 plan, `docs/plans/stage-2-<lane>.md`, and the api lane keeps the index, `docs/plans/stage-2.md`, as it kept Stage 1's. The app lane writes handoff 3 for all three lanes.

**Plan only.** No Stage 2 route, migration or contract change is built until the founder says to start Stage 2 (the coordinator's note, 2026-12-10). This PR adds this plan, the index, FQ44 to FQ48 and ADR-042 (proposed).

**Who edits this file:** the api thread. The other lanes ask for changes through the coordinator, or under "Needs from the other lanes" in their own `docs/progress/<lane>.md` (ADR-037).

## 1. Where it starts

- **On `main`** (Stage 1; `docs/journal/api.md` section 1):
    - migrations 0001 to 0013: geography and the buyer's profile, the command path (receipts, audit and outbox events, T54), merchants, branches and staff grants with their capabilities (T20), uploads and the worker, verification, the catalog, the stock ledger (T22 to T24, ADR-040), staff invitations and feature switches (`app.feature_available`, `app.branch_suspended`);
    - every contract operation built (`services/api/src/routes.ts` `PLANNED` is empty): 55 operations and 139 schemas, Stage 0 and 1 only;
    - the privacy matrix and the leak scanner over all 55, with 15 of `docs/TECH-DESIGN.md` section 9's 18 roles active (`tests/src/privacy/matrix.ts`; the three `plan.*` roles wait for Stage 7);
    - `dev` deployed by `deploy-dev` on every merge, the Supabase probe green (68 checks), Ouagadougou open with its four zones, six fixture products.
- **Stage 1's hooks for Stage 2,** each taken up below:
    - `StockMovement`'s description (`packages/contracts/src/schemas/stock.ts`) leaves to Stage 2 how a discrepancy or a count against promised units is recorded (spec §9, "Physical exceptions"): slice 5;
    - `open_requests` is "zero until Stage 2" in the contract's `Impact` (`packages/contracts/src/schemas/studio.ts`) and in `impactOf` in `services/api/src/studio-geography.ts` and `studio-switches.ts`: slice 3 counts them;
    - `services/api/src/photos.ts` keeps branch photos private "before Stage 2's public pages": slice 7 makes their public derivatives (ADR-010);
    - uploads belong to a merchant: `app.upload.merchant_id` is `NOT NULL`, its `purpose` has three values (migration 0007), and `app.upload_in_use` (migrations 0009, 0010) knows only branch, verification and catalog photos, so FQ40's retention would discard anything else after a day: slices 3, 4 and 8.
- **What the other lanes asked for** (through the coordinator, 2026-12-10):
    - the app lane (`app/st2-plan`: `docs/plans/stage-2-app.md`, `docs/design/handoff-3/brief.md`) keeps this plan's order, with search (B05) after the handover (this plan's slice 7), typed (FQ14), and needs nine things in the contract, all in slice 2 (section 3, "The app lane's needs");
    - the web lane listed its Stage 2 states (S04, S05, W03) for handoff 3; slice 2 shapes the contract to them (section 3, "The web lane's states").
- **Owed from Stage 1:** the CI-configuration PR the reviews asked for (a check for duplicate ADR, FQ and limitation numbers; `.gitattributes` in `ci_config_guard.py`'s first guard; a test of `ops_steps.py`'s variables), under a freeze, before slice 2 (section 2, row 1c).

## 2. The slices, in order

One branch and one PR per slice, each from `main`, each through `CLAUDE.md`'s loop: the slice's own plan in `docs/plans/stage-2-<slice>.md`, pasted in the PR; the tests first from the spec, with fake clocks for everything timed; run against Postgres as each role of the privacy matrix and in each state `docs/TECH-DESIGN.md` section 9 names (a request active, revised, reserved, fulfilled, expired, closed; an offer current, stale, expired, declined; a reservation held, expired, redeemed, disputed; a branch active or suspended; a zone active or archived); a general review and a privacy-and-security review (`docs/GITHUB.md` step 3); the specialist reviews named below. A slice whose plan grows past one PR splits as Stage 1's slices 5 to 7 did, with its migration numbers moving up. "Freeze" marks a CI-configuration PR (T58). Before any `ops` script runs on `dev` (a seed, a key), the api thread claims `dev` through the coordinator and releases it after.

The order is the one sent to the coordinator (2026-12-10), which the app lane kept: a request comes before an offer, an offer before a reservation, a reservation before its handover, and a handover before its review, which the public storefront shows.

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `api/st2-plan` | This plan; the index, `docs/plans/stage-2.md`; FQ44 to FQ48; ADR-042 proposed | | Merged |
| 1c | `api/st1-ci-checks` | **Freeze.** Stage 1's owed CI checks (section 1) | Slice 1 | Merged |
| 2 | `api/st2-contract` | **Every Stage 2 operation in the contract, with the mock's examples** (section 3) | Slice 1c; the founder's word to start Stage 2 | Merged; Studio's smoke tests green; the app and web lanes told |
| 3 | `api/st2-requests` | **Requests, their states, revisions and dispatch; Demandes; buyer uploads; `dev`'s Stage 2 people and shops** (section 4): migration 0014 | Slice 2 | The routes green on `dev`; the seed applied; the app lane told |
| 4 | `api/st2-offers` | **Offers, threads and matches** (section 5): migration 0015 | Slice 3 | The routes green on `dev`; A03, A04; the app lane told |
| 5k | `api/st2-pickup-key` | **`ops keys` stages only the keys an app lacks,** then runs once from `main` to stage `PICKUP_KEY` (section 6) | Slice 4 | `PICKUP_KEY` staged on `monbro-api-dev` |
| 5 | `api/st2-reservations` | **Reservations, the request's reserved state and the pickup credential** (section 6): migration 0016 | Slices 4 and 5k; FQ45 and FQ47's answers or defaults | The routes green on `dev`; A05, A08; the app lane told |
| 6 | `api/st2-handover` | **Redemption, receipts, reviews and Espace Pro's counts** (section 7): migration 0017 | Slice 5; FQ44 and FQ46's answers or defaults | The routes green on `dev`; A10; the app lane told |
| 7 | `api/st2-search` | **Global search and the public storefront** (section 8): migration 0018; ADR-041 | Slice 6 | The routes green on `dev`; the app and web lanes told |
| 8 | `api/st2-support` | **Support cases, Studio's S04 and S05, and A14's rest** (section 9): migration 0019 | Slice 6 | The routes green on `dev`; A14; the app and web lanes told |

Gate A's report: the lanes that finish first write their parts and wait; the lane that finishes last assembles them (`docs/MILESTONES.md`, "Joint gates"; the index, section 4).

## 3. Slice 2, the contract (`api/st2-contract`)

Every Stage 2 operation, before any route, so that the app and web lanes build on the mock at once, as Stage 1's contract slice did. The spec's paths where spec §28 gives them (`/v1/intents`, `/v1/reservations`, `/v1/purchases/{id}/redeem`); the names below are working names, which the slice settles. If its review finds one PR too large, it splits at "Support and Studio", which the app needs last.

- **Requests (the buyer):** `createIntent` (`POST /v1/intents`), `getIntent`, `listMyIntents`, `updateIntent` (`PATCH /v1/intents/{id}` with `If-Match`), `renewIntent`, `closeIntent`; a category's requirement fields for B06 (on `listCategories` or `getCategorySchema`).
- **Demandes (Espace Pro):** `listLeads` and `getLead` per branch (the shop's projection of a request), `reportIntent`.
- **Offers and matches:** `createOffer` (`POST /v1/intents/{id}/offers`), `reviseOffer` (a new version; reconfirming for a new revision is a `reviseOffer` against the current revision), `withdrawOffer`, `getOffer` (the buyer's and the offering branch's projections), `declineOffer`, `listIntentMatches` (`GET /v1/intents/{id}/matches`: typed, private offers only in Stage 2; retail quotes join in Stage 3 and Plans d'offre in Stage 6).
- **Threads:** `listThreadMessages`, `sendThreadMessage` (with a client delivery id), `reportThreadMessage`.
- **Reservations and purchases:** `createReservation` (`POST /v1/reservations`), `getReservation`, `listMyReservations`, `cancelReservation`, `getPickupCode`, `reissuePickupCode`; Espace Pro's `listBranchReservations` and `releaseReservation` (M12; FQ45), `findBranchPurchase` (by the reference the buyer shows, never the code), `listBranchPurchases` (M16), `redeemPurchase` (`POST /v1/purchases/{id}/redeem`); the buyer's `getPurchase` (with its receipt) and `listMyPurchases`; `getBranchDashboard` (M04).
- **Reviews (spec §20):** `createReview` (one per purchase, after a verified handover), `respondToReview` (once, by the branch), `reportReview` (by the branch, to Studio); FQ44 says what's public.
- **Search and the storefront:** `search` (B05), `getPublicStorefront` (W03 and B31, by `public_id`), `listStorefrontReviews`.
- **Support and Studio:** the buyer's `createSupportCase`, `listMySupportCases`, `getSupportCase`, `addSupportCaseMessage`. Studio's, each with the roles that may call it: `searchStudioAccounts`, `openStudioAccount`, `revokeStudioAccountSessions` (support and admin, with a case); `listStudioSupportCases`, `getStudioSupportCase`, `updateStudioSupportCase` (support and admin; finance's money cases come with Stage 4); `listStudioIntentReports`, `getStudioIntent` (support and admin), `decideStudioIntentReport` (admin); `listStudioReviewReports`, `decideStudioReviewReport` (admin hides or keeps, with a reason); `StudioOverview`'s queues gain `support_cases`, `intent_reports` and `review_reports`.
- **Upload purposes:** `request_photo` and `case_evidence`, the buyer's own (no `merchant_id`), and `offer_photo`, the merchant's; photos only (JPEG, PNG). All three stay private and are read only through short-lived URLs issued after the authorization check, for that reader and that object (T14; ADR-010). The worker re-encodes each image and strips its metadata and location before anyone else can read it, as it does for Stage 1's branch photos and verification documents (spec §4; T14).
- **Error codes,** each with its message in `packages/contracts/strings/shared.errors.json`: likely `INTENT_EXPIRED` (renew first), `OFFER_STALE` (the offer's version or its request's revision moved, or it expired: review it again), `BALANCE_CHANGED` (the amount to collect isn't the one the cashier confirmed), `PURCHASE_ON_HOLD` (a case holds it). `STOCK_CONFLICT` keeps `available`. A wrong pickup code needs one neutral code, the same for a wrong, expired or replaced code (T25); a purchase at another branch answers NOT_FOUND (T7). The slice names the final list.
- **Conventions on every Stage 2 answer:** `server_time` on every timed read (a request's expiry, an offer's validity, a reservation's deadline, a code's expiry), and every countdown runs from it (T1); cursor pagination with a stable id tie-break (spec §28); a pickup code only in `getPickupCode`'s answer, never in a list, a receipt, an idempotency record or a log (T13), and the app keeps it in memory only while B23 is open (FQ50, the app lane's); a shop sees a reference for a request or a purchase, never a buyer's name or phone (FQ48).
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
    - S04: accounts found by a phone number's last digits or a reference, masked (T13), with "no account" distinct from an empty queue; the access reason, linked to a case, recorded before an account opens; the account still masked, with its allowed actions; a recovery (a lost or recycled number: the old sessions revoked) or a deletion request, with reason and outcome. In Stage 2 Studio records both requests and can revoke an account's sessions; moving an account to a new number, restoring access to payment history and processing a deletion come with spec §32 in Stage 8, and Stage 2 has no payment history yet;
    - S05: the queue of reported requests, with no budget in any of it (T8); one request with its decision, its reason and its effect on offers and threads (spec §19);
    - W03: the branch's verified details, hours, address and landmark, photos and verified-purchase reviews (FQ44); fresh prices and Plans d'offre come with Stages 3 and 6, so their sections are empty until then; restricted or closed (a suspended branch reads closed, as in Stage 1); an unknown or unpublished link answers exactly as a missing one (T7, T16).
- **Tests:** the contract's own, the mock's, `openapi:check`, and `web-smoke` before pushing (Stage 1 plan, R4).

## 4. Slice 3, requests, their states, revisions and dispatch (`api/st2-requests`)

- **Routes:** the buyer's request operations, the category's requirement fields and Espace Pro's Demandes (section 3).
- **Migration 0014:** `intent` (the buyer, the private `max_total_xof`, status, version, expiry; a private note only if FQ49, the app lane's, asks for one: its default is none), `intent_revision` (the category, description, quantity, condition, hard requirements, warranty, accepted alternatives, photos, as of each material edit), `intent_zone` (the zones snapshotted at publication and each expansion), `intent_dispatch` (unique per request and branch), `intent_report` (a branch's report, for slice 8's S05), `category_schema` (each category's requirement fields, versioned; on `dev`, the specs' fixtures' categories only, FQ20). Uploads: `merchant_id` nullable, with a check that a merchant's purpose has one and a buyer's has none; `purpose` gains `request_photo`, `offer_photo` and `case_evidence`; `app.upload_in_use` replaced to count request photos (slice 4 adds offer photos, slice 8 case evidence), each with a test that an attached upload outlives FQ40's retention; `decide`'s `upload.create` for a buyer's own purposes.
- **The request's states** (`docs/TECH-DESIGN.md` section 9; spec §4): a draft stays on the phone (spec §4: "Save drafts locally"); publishing makes it active; a material edit makes a new revision and it stays active ("revised" is an active request past its first revision); a reservation makes it reserved (slice 5); the handover makes it fulfilled (slice 6); its expiry makes it expired, at read time; `closeIntent` closes it. Closed, expired and fulfilled take no lead or offer; `renewIntent` reopens an expired or fulfilled one with fresh dates, rechecking eligibility (spec §4: "Reopen for another unit only on explicit buyer action with fresh dates and stock").
- **The rules, tested first:**
    - publishing needs an account (T19), a category, a description, a whole positive `max_total_xof`, a quantity (1 by default), a condition and at least one active zone (spec §4); the request snapshots its revision, zones and expiry, seven days by default (FQ25);
    - dispatch reaches each eligible branch once (unique request and branch): a verified merchant whose permitted activities include answering requests, a branch in one of the request's zones that sells its category, and `requests` available there (`app.feature_available`, T6); computed in the publishing command's transaction, with no external call;
    - T8: `max_total_xof` is in the owner's projection only. The lead's projection is a whitelist with no budget, phone or name (FQ48); a test plants a budget, a phone and a name as sentinels and the scanner finds none in any shop's answer, log or outbox event;
    - T26: a material edit (product, quantity, condition, requirements) makes a new revision and marks the older revision's offers "À reconfirmer"; changing the budget makes no revision and tells no shop (the lead's projection is byte for byte the same before and after, `server_time` aside); `If-Match` refuses a stale version (VERSION_CONFLICT), so two devices can't replace each other's edits;
    - A02: adding zones dispatches only to branches newly eligible, once; the buyer's Mes zones changing touches no request (T17);
    - expiry is read at read time from the database's clock (T1); an expired request leaves every queue and is routed again only on `renewIntent` (T26; A05's first half);
    - a request's visible text isn't refused for looking like contact details: spec §4 asks for a warning, which the app gives from `@monbro/domain`'s detector before publishing (T14);
    - Studio's impact counts: `open_requests` in the geography's and the switches' previews counts the active requests that reach an affected zone (`impactOf`, both modules);
    - A14 in part: a request keeps its snapshot when one of its zones is archived; no new dispatch reaches an archived zone or a suspended branch, and the buyer is offered replacement zones (B08, as Stage 1's archived zones on `Me`).
- **`dev`'s people and shops for Stage 2,** proposed here so that each flow can be tried on `dev` from this slice on: Gate A needs five people (Ben, a second buyer, two shop owners and a cashier). The slice proposes, with exact steps, either more test numbers in `DEV_TEST_CODES` (the founder adds them) or two synthetic verified shops seeded in Ouagadougou with television stock and category schemas from the specs' fixtures (T60), applied by `ops seed` under a `dev` claim; the founder then plays each person by signing in with its test number.
- **Audiences:** `self` (the request's owner, with the budget) and a new `lead` audience (a dispatched branch's staff); Studio's request view has no budget for any role (T8 names only the owner and the server's matching).
- **Privacy matrix:** `buyer.owner`, `buyer.other`, `seller.eligible_branch` and `staff.manager` and `staff.owner` at a dispatched branch, `seller.competing_branch` (dispatched too), `cashier.branch` and `cashier.other_branch` (who answer no lead), `staff.revoked`, `staff.suspended_branch`, a guest, each Studio role; the request active, revised, expired and closed; a zone archived.

## 5. Slice 4, offers, threads and matches (`api/st2-offers`)

- **Routes:** offers, matches and threads (section 3).
- **Migration 0015:** `offer` (one branch, one request), `offer_version` (the request revision it answers, the exact variant, quantity, unit price, mandatory charges and the total for the requested quantity, condition, warranty, photos, validity; "Alternative" with the changed specification when it isn't the requested product), `thread` (unique per request and branch), `message` (author, time, text, unique delivery id per thread and author), `message_report` (for slice 8's queue); `app.upload_in_use` counts offer photos.
- **The rules, tested first:**
    - an offer comes from a dispatched branch's staff with `answer_requests` (T20), for its request's current revision while it's active, from a variant with free stock at that branch; a stale revision or an undispatched branch is refused (spec §28), and the refusal says nothing about the request's budget;
    - T8: an offer above the budget is acknowledged in exactly the same words, status and shape as one within it, and left out of the buyer's matches and of "Offres reçues"; the shop's view of its offer never says whether the buyer saw it; lowering the budget recomputes the matches at read time and tells no shop;
    - T27: an edit makes a new version, and only the version the buyer reviews can be reserved ("Vérifier la nouvelle offre"); an expired or stale offer stays readable, its action disabled; a declined offer stays readable to its branch as declined;
    - T28 and spec §5's order: matches are computed on each read, never stored in Stage 2 (spec §31's match keys come with Stage 3's alerts and Stage 5's push): access and supply, then geography and identity (an "Alternative" only when the request accepts alternatives), then specifications and money; sorted by comparable total or recency, then id;
    - T10, A03: a competing branch can't open another's offer, thread or photo (NOT_FOUND, T7); a thread is read and written only by the request's owner and that branch's authorized staff, checked on every read and write; a retried send with the same delivery id returns the same message; a reported message is kept as a snapshot for Studio (slice 8), never the thread;
    - A04: after a material edit, the earlier revision's offers show "À reconfirmer" and can't be reserved until reconfirmed;
    - the locks: ADR-042's order (section 6), with `updateIntent` racing `createOffer` and `reviseOffer` racing a read of matches tested on real connections.
- **Audiences:** the offer for the buyer, for its own branch (by role), and none for a competitor; a thread's participants.
- **Privacy matrix:** as slice 3's, with `seller.competing_branch` holding its own offer and thread, and the photos and messages planted as sentinels for every other audience; the offer current, stale, expired and declined.

## 6. Slice 5, reservations, the reserved state and the pickup credential (`api/st2-reservations`)

- **First, slice 5k:** the pickup code's digest and its encrypted copy (T13) need a server key of their own, `PICKUP_KEY`, so that rotating the sign-in's keys never voids a code; two subkeys derived from it (HKDF), one for the digest and one for the encrypted copy, so the two stay separate. `ops keys` makes and stages every key and signs everyone out when it runs again (`tools/ops/src/run.ts`), and its job takes no input (`tools/ci/ops_steps.py` `INPUTS`). So 5k changes `ops keys` to stage only the keys an app lacks (`flyctl secrets list` gives the names, never the values), tested on fakes; a later rotation becomes its own option, with its own CI PR when it's needed. No workflow change. `services/api/scripts/image.ts`'s `SECRET_LIKE` learns `PICKUP_KEY`. It runs once from `main` under a `dev` claim, before slice 5 merges: the API refuses to start without the key. Rotating `PICKUP_KEY` would void every live code (each buyer would need a reissue): only by a deliberate step, never by `ops keys`.
- **Routes:** reservations, the pickup code and M12 (section 3).
- **Migration 0016:** `reservation` (the offer version reserved, the snapshots of product, price, total, branch and disclosures, the deadline), `purchase` (its state, the amount to collect at the counter, its reference), `pickup_credential` (a keyed digest, a separately encrypted copy, its expiry, replaced on reissue), `stock_exception` (spec §9's physical exceptions, below), and the stock reasons `reserve` and `release`, which move free to reserved and back (spec §9).
- **ADR-042, proposed with this plan** (`docs/DECISIONS.md`): T24's order gains Stage 2's objects. After the receipt, the geography's and the switches' shared advisory locks and the caller's grants held `FOR SHARE` (`services/api/src/command.ts`, `grants.ts`): campaign, request, offer, catalog variant, branch stock and pool, reservation, purchase, pickup credential (participation's place, which Stage 4's participations share), finance rows; several of one kind in code-point order of their ids. `docs/INVARIANTS.md` T24 names them in the first slice that takes them.
- **The rules, tested first:**
    - T23: one transaction rechecks the offer's version, price, branch, zone rules, expiry and free stock, allocates, snapshots, creates the reservation and its purchase, moves the request to reserved and issues one credential; "À payer au retrait"; nothing upfront;
    - one active reservation per request: while reserved, the request takes no new dispatch or offer and its other offers can't be reserved; its leads read as paused, without saying why or where; when the reservation is cancelled or lapses, the request is active again if it's still valid (spec §4: "Pause new solicitation. On cancellation or expiry, buyer may resume if request remains valid");
    - A08 and T24: two buyers reserving the last unit under compatible offers, on real concurrent connections: one succeeds, the other gets STOCK_CONFLICT with what is still available;
    - lapsed holds never block a unit: `createReservation`, under the line's lock, first releases that line's lapsed reservations, each once, guarded by its state; tested with the worker's sweep stopped;
    - the deadline: FQ47's default (24 hours after reserving, FQ25; if that instant falls while the branch is closed, the end of the branch's next opening period after it; never shorter than 24 hours), snapshotted, and shown with the branch's hours before reserving (spec §14);
    - A05: a release returns the unit once, whether the buyer cancels, the deadline passes (at read time, at the next reservation of the line, and the worker's sweep keyed by reservation), or a case resolves it, in any order and at once; the request can be resumed only if it's still valid, otherwise only after `renewIntent`;
    - the races ADR-042 orders, each on real connections: `updateIntent` against `createReservation` on the old revision; `reviseOffer` against `createReservation` on the old version; `cancelReservation` against the sweep;
    - T13: the code is shown only through `getPickupCode`, to its buyer, on any of their devices, with `Cache-Control: no-store`; a reissue is audited, throttled and voids the old code; no code in a list, a receipt, an idempotency record, an outbox event or a log (the scanner plants one);
    - FQ45's default: a shop can't cancel a buyer's reservation before its deadline; `releaseReservation` acts only on a lapsed one; M12 lists the branch's reservations without codes, names or phone numbers (FQ48);
    - spec §9's physical exceptions: a discrepancy or a count that finds fewer units than the line holds records the part free stock covers as a movement; the rest becomes a `stock_exception` naming the units uncovered and the reservations of that line, which stay counted as reserved (the database refuses negative stock, T22) until each is fulfilled at its accepted terms or resolved by a case (slice 8), when its release and the pending discrepancy move together; new reservations of the line pause until a count settles it. The exception shows in M04's count (slice 6), on the buyer's reservation as disputed, and in Studio's list (slice 8). Nothing is cancelled silently;
    - A01's API part: reserving needs an account (T19) and rechecks branch and stock at that moment; the reservable retail quote that completes A01 comes with Stage 3 (a departure from `docs/MILESTONES.md`, which lists A01 in Stage 2: the index, section 5).
- **Audiences:** the reservation for its buyer; a `branch_order` audience for M12 and the counter (the reference, product, quantity, amount to collect, deadline; no code, name or phone).
- **Reviews:** money and concurrency, besides the two every slice has.
- **Privacy matrix:** `buyer.owner`, `buyer.other`, `cashier.branch`, `seller.eligible_branch`, `cashier.other_branch`, `seller.competing_branch`, `staff.suspended_branch`, a guest, each Studio role; the reservation held and expired; the request reserved.

## 7. Slice 6, redemption, receipts, reviews and Espace Pro's counts (`api/st2-handover`)

- **Routes:** `redeemPurchase`, `findBranchPurchase`, `listBranchPurchases`, `getPurchase`, `listMyPurchases`, `createReview`, `respondToReview`, `reportReview`, `getBranchDashboard` (section 3).
- **Migration 0017:** the redemption (once per purchase), the receipt (immutable: product, variant, branch, paid at the counter, paid through the partner, outstanding, the handover's time: ux B22 and B24; the staff grant that confirmed it kept for audit, not on the buyer's receipt), a purchase's hold (set by slice 8's cases), the review (unique per purchase, its five ratings, its text, the branch's one response, its reports), and pickup-code attempts for the throttle.
- **The rules, tested first:**
    - T25, A10: only a session with `confirm_pickups` at the purchase's branch redeems (the cashier or the owner; FQ35's default gives the manager none); the server checks the code, the branch, the expiry, any hold and the purchase's state, then records redemption, fulfilment, the stock's handover movement and the sale in one transaction, in ADR-042's order (the purchase found first without a lock, then its locks taken in order and its state read again); a repeat returns the recorded receipt; a wrong code, an expired one or a replaced one completes nothing and says nothing about any buyer, and another branch's cashier gets NOT_FOUND;
    - a reissue racing a redemption: the redemption that holds the credential's lock decides with the code current then (real connections);
    - the expected balance: when the amount to collect isn't the one the cashier confirmed, nothing is recorded (BALANCE_CHANGED); a counter receipt's reference is taken when money is due;
    - a timeout at the counter leaves the purchase open, and the app reads its state again before showing any action; nothing is handed over on an unconfirmed code (spec §14);
    - attempts are throttled per purchase and per session, and audited (RATE_LIMITED);
    - the handover closes the request as fulfilled (spec §4);
    - spec §20: a review only after the verified handover, one per purchase, by its buyer, with price compliance, accuracy, availability, service and collection experience rated apart; the branch responds once and can report it to Studio, never edit or delete it; what's public is FQ44's;
    - FQ46's default: a reservation made before its branch's suspension can still be collected until its deadline; nothing new starts there;
    - M04's counts (pickups due, exceptions, unanswered leads) are the active branch's, for the caller's capabilities there (T20).
- **Reviews:** money and concurrency (the handover's single transaction and its races with a release and a reissue).
- **Privacy matrix:** as slice 5's, with the receipt and the review planted for other audiences; the reservation redeemed.

## 8. Slice 7, global search and the public storefront (`api/st2-search`)

- **Routes:** `search`, `getPublicStorefront`, `listStorefrontReviews` (section 3).
- **Migration 0018:** the search index over verified catalog entries and their aliases (spec §26's `alias`, the synonyms table ADR-023 names, which Stage 1 left out: `docs/plans/stage-1-catalog.md`), and over published storefronts in active zones.
- **Search:** Postgres full-text search with a French configuration (ADR-023), typed results (a catalog entry or a shop in the buyer's zones), and an empty answer that offers Trouve-moi ça with the words typed (B05). Every result is checked again at the action (spec §5). Two departures from ADR-023 go in **ADR-041**, written in this slice and answered before anything is built on it: requests stay out of the index (a shop's leads are filtered by branch and category, never searched, and no one else may find them), and the text folding (ADR-023 names the `unaccent` extension; the API already folds text its own way, `app.fold`, migration 0013, which needs no extension; the slice measures both on the fixtures).
- **The storefront:** the same `PublicStorefront` whitelist as M20's preview (T9), with verified-purchase reviews as FQ44 says and the branch's photos as public derivatives the worker makes once the merchant is approved (ADR-010; `photos.ts`); a `public.read` decision in `authz/decide.ts` (the journal's follow-up, moved here from Stage 7); an unpublished or unknown `public_id` answers exactly as a missing one (T7, T16); restricted and closed as FQ42 and Stage 1 say.
- **Privacy matrix:** a guest, `buyer.owner`, the shop's own staff, `seller.competing_branch`, each Studio role; the branch active and suspended; the scanner checks that no review carries a buyer's name, phone or purchase id, and that no private photo's URL appears.

## 9. Slice 8, support cases, Studio's S04 and S05, and A14's rest (`api/st2-support`)

- **Routes:** support and Studio (section 3).
- **Migration 0019:** `support_case` (its buyer, its reference, its kind: a purchase or reservation, a pickup problem, account access, a deletion request; status, assignee), its timeline and evidence, Studio's access reasons, moderation decisions on reported requests, messages and reviews; `app.upload_in_use` counts case evidence.
- **The rules, tested first:**
    - a case names a purchase, reservation or request of its buyer's own, or none (account access); its evidence uploads are private and read through short-lived URLs (T14);
    - a pickup problem opened before the handover puts the purchase on hold: redemption answers PURCHASE_ON_HOLD, and M16 shows "disputed" without the case's content (spec §14, §17); Studio resolves it (the hold lifted, or the reservation released once, slice 5's exceptions included);
    - T13: Studio finds accounts by a number's last digits or a reference and sees them masked; opening more needs a case and a recorded reason, audited; nobody in Studio sees a budget (T8), nor a whole thread, only a reported message's snapshot;
    - recovery: Studio can revoke an account's sessions, with a case and a reason (spec §32). A known limit until Stage 8: whoever holds a recycled number can still sign in to the old account, because moving an account to a new number comes with spec §32's recovery then;
    - S05: a reported request decided with a reason: dismissed, or removed from every branch's queue, its open offers suspended and its threads read-only; existing reservations and receipts kept (spec §19);
    - a reported review hidden by Studio's admin with a reason stays recorded; the shop can't remove it (spec §20); appeals of Studio's decisions come with Stage 8's appeals, as Stage 1 left verification's;
    - A14: a zone deactivated or a branch suspended stops new requests, offers and reservations there, keeps every existing reservation, receipt, thread and case readable, and gives the buyer a way forward (replacement zones, a support case).
- **Audiences:** Studio's split by role from here on (support masked, finance, admin: the journal's follow-up on per-role Studio whitelists), and the case for its buyer.
- **Privacy matrix:** `buyer.owner`, `buyer.other`, the branch's staff, `studio.support`, `studio.finance`, `studio.admin` separately; a reservation disputed; the branch suspended and the zone archived.

## 10. Risks

| # | Risk | What it would cost | What this plan does |
|---|---|---|---|
| R1 | **The budget through a side channel:** a different acknowledgement, status, count, order or error for an offer above it | A shop learns a buyer's ceiling (T8), Mon Bro's first promise broken | Projection equality tests (an offer above and one within the budget give the shop identical answers, `server_time` aside); budget changes leave the lead byte for byte the same; no "seen" state; the scanner's budget sentinel in every shop's answer, log and outbox event |
| R2 | **A pickup code that leaks or can be guessed** | A unit handed to the wrong person | Its own key and subkeys (slice 5k); a keyed digest and an encrypted copy (T13); read in one operation only, `no-store`; throttled per purchase and session; never in a receipt, an idempotency record or a log |
| R3 | **The last unit and the release:** races between reserving, revising, cancelling, the deadline's sweep, a reissue and the handover | A unit promised twice, released twice, or reserved on a stale offer | ADR-042's order, written once; lapsed holds released under the line's lock; each named race tested on real connections against Postgres 17.11; state guards on every counter; a money and concurrency review on slices 5 and 6 |
| R4 | **Time:** seven days, offer validity, 24 hours, a code's expiry | An expired offer reserved, or a valid one refused | Every check reads the database's clock after the locks (T1); fake clocks in every test; `server_time` on every timed answer; `dev`'s clock is 696 s ahead, and nobody moves it without the founder's yes, so A05's seven days are shown by tests, not on `dev` |
| R5 | **The contract's size** (about 50 operations at once) | A long review, or churn for the other lanes | One contract PR before any route, split at "Support and Studio" if the review asks; later changes additive, and the other lanes told first |
| R6 | **Search reaching private data** | A request or a shop's private text found by anyone | Only verified catalog entries and published storefronts in the index; never requests, offers, threads or phones; results rechecked at the action |
| R7 | **Studio's access to private data** (S04, S05) | Support reading what a case doesn't need | Masked by default, a case and a reason before more, audited; no budget for anyone in Studio; a reported message's snapshot, never the thread |
| R8 | **The privacy matrix's run time** (about 4 minutes for 55 operations; about 105 after Stage 2) | `ci` slower for every lane | Measure on each slice; if `ci` passes about 12 minutes, shard the privacy run in a CI-configuration PR under a freeze |
| R9 | **The pickup key on `dev`** | The API won't start after slice 5's deploy | Slice 5k stages `PICKUP_KEY` before slice 5 merges; `deploy-dev`'s health check catches it otherwise |
| R10 | **Buyer uploads lost or misowned** | A request's photo discarded by FQ40's retention, or attached by someone else | Migration 0014 widens uploads with an owner check; `app.upload_in_use` grows with each slice, each with a retention test |
| R11 | **A message to a real person** | An SMS or push to someone outside the project | None in Stage 2 (push is Stage 5, FQ12); outbox events only; on `dev`, synthetic fixtures and the founder's test numbers (T60) |
| R12 | **A product question inside a slice** | A slice stops | `docs/QUESTIONS.md` first, FQ44 to FQ48 now (FQ49 and FQ50 the app lane's), and the safest reversible reading built |

## 11. Questions for the founder

Five new ones, in `docs/QUESTIONS.md`, each with a default that stands until answered:
- **FQ44.** What a review shows on the public storefront (W03, B31). Spec §20 fixes one review per purchase, five aspects rated apart, a merchant response and a report and appeal path; the open point is what's public. Default: the five ratings and an optional short text, no buyer's name, "Achat vérifié" with the month of the purchase, and the branch's response.
- **FQ45.** Whether a shop may cancel a buyer's ordinary reservation before its deadline. Default: no; the buyer cancels, the deadline lapses it, or a support case resolves it.
- **FQ46.** Whether a reservation made before its branch's suspension can still be collected. Default: yes, until its deadline; nothing new starts at that branch.
- **FQ47.** The pickup window (spec §14: the branch configures one; an eligible window when the deadline would fall while the shop is closed). Default: no window of the branch's own in Stage 2; 24 hours after reserving (FQ25), moved to the end of the branch's next opening period when it falls while the branch is closed, never shorter.
- **FQ48.** What shops see of a buyer on leads, threads, reservations and the counter. Default: no name and no phone; a reference only. The app lane's plan cites it for the same question.

The app lane reserved two more for its own plan: FQ49 (a private note on a request; default none) and FQ50 (the pickup code offline at the counter; default kept in memory only while B23 is open).

Also flagged here, not new questions: FQ35's default gives a manager no `confirm_pickups`, so the counter is the cashier's or the owner's; FQ25's values (seven days, 24 hours) are snapshotted per transaction; one active reservation per request (spec §4's "Active → reserved").

## 12. What's needed from the founder

1. **This plan, FQ44 to FQ48 and ADR-042**, through this PR; the defaults stand meanwhile.
2. **The word to start Stage 2.** Nothing in this plan is built before it.
3. **ADR-041,** in the search slice's PR (requests out of the index; the text folding).
4. **Five people on `dev` for Gate A** (Ben, a second buyer, two shop owners and a cashier): slice 3's PR proposes test numbers or a seed, with exact steps. How many numbers `DEV_TEST_CODES` holds now (not the numbers) would help.
5. Nothing else in GitHub, Fly, Expo or Apple: `PICKUP_KEY` is made and staged by `ops`, never typed by anyone.

## 13. Design handoff

None from this lane. Handoff 3 is the app lane's (`docs/design/handoff-3/brief.md` on `app/st2-plan`), for all three lanes, with the web lane's S04, S05 and W03 states.
