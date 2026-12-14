# Stage 2, slice 3: requests, their states, revisions and dispatch (`api/st2-requests`)

The api lane's slice 3 (`docs/plans/stage-2-api.md` section 6), in two parts, each its own PR, like slices 2c and 2d. Sources: spec §4, §5, §28, §32; ai §5, §7.2, §7.3; cat §8.1 to §8.3; the contract's part 2 (PR #92: `packages/contracts/src/operations/intents.ts`, `schemas/intents.ts`); T1, T6, T7, T8, T9, T14, T17, T19, T24, T26, T46, T54, T59, T64, T65, T66, T73; ADR-042 (the request in T24's order), ADR-045 (dispatch is a record, never a grant), ADR-051 (no commerce command locks a catalog entry); FQ25 (seven days), FQ48 (a short reference, no name or phone), FQ55, FQ66, FQ69, FQ74.

## 1. The parts

- **Part 1, the buyer's requests** (this branch, `api/st2-requests`): the contract's short `reference`; migration 0023; `previewIntent` (with the read limit's second scope), `createIntent`, `getIntent`, `listMyIntents`, `updateIntent`, `renewIntent`, `closeIntent`, `createMyUpload`, `getMyUpload`; dispatch records at publication, expansion and renewal; Studio's `open_requests` impact counts.
- **Part 2, Demandes** (`api/st2-leads`, after part 1 merges): `listLeads`, `getLead`, `reportIntent` (`app.intent_report`, migration 0024), each through the predicate on every call; a request photo's URL for a branch; dispatch once to a branch that becomes eligible for an open request (a registration made active, slice 2c's rechecks); the `seller.*` roles in the privacy matrix (section 6 of `stage-2-api.md`'s list).

Part 1 has no shop-side read: no branch reads a request until part 2, so its privacy matrix rows are the buyer's and Studio's, and its dispatch is a record and an outbox event with ids only.

## 2. The contract (part 1's first commit)

- **A short reference for a request** (FQ48's default: "A shop sees a short reference for a request and for a purchase"; the app lane's ask, 2026-12-14 03:47 UTC, for M05 and handoff 3's F16 and F17): `reference` on `Intent`, `IntentSummary`, `LeadSummary` and `Lead` (through `leadFields`), the purchase reference's form (`^[A-Z0-9]{4}-[A-Z0-9]{4}$`, from an alphabet without `0`, `O`, `1` and `I`), unique across requests, drawn at publication and never changed. A display label only: every route takes the request's id, so a guessed reference opens nothing (T7); it names nothing else. `Lead.id` and `BranchOffer.intent_id` drop "reference" from their descriptions. Optional in the schema for now: the app lane's typed fixtures of `Intent` (`apps/mobile`, which the root typecheck builds) don't carry it, and a field they lack breaks them; the server serves it on every request from part 1, and a later commit makes it required once the app's fixtures carry it (the app lane told). The contract's pinned lead fields (`packages/contracts/src/contract.test.ts`, "shows a request to a branch's staff …") name it: the whitelist widened on purpose, by FQ48's default.
- No other change: part 2's operations were declared with the contract.

## 3. Migration 0023 (`db/migrations/0023_requests.sql`)

- `app.intent`: `id`, `user_id` (the buyer), `reference` (unique), `state` (`active`, `reserved`, `closed`, `fulfilled`, `removed`: expired is read, never stored, T1), `revision`, `routing` (1 at publication, one more at each renewal), the private `max_total_xof` (whole, at least 1, T8), `description` (FQ66), `version`, `expires_at`, `created_at`, `updated_at`. Only `reserved`, `fulfilled` and `removed` are reached by later slices (5, 6, 8); the check allows them now.
- `app.intent_revision` (`intent_id`, `revision`): the catalog entry and the version the buyer saw (T64), its snapshot as `IntentProduct` shows it (title, brand, image, family and variant ids, so the catalog moving changes nothing shown, T72), the requirements as given with their labels (`Requirement`), the condition, the quantity, the warranty and `accepts_alternatives` (both material, the contract's `IntentChange`). Never changed after insert.
- `app.intent_zone` (`intent_id`, `zone_id`): Mes zones at publication and the zones added, each with when; only added to (spec §28; T17: Mes zones changing later touches no request).
- `app.intent_photo` (`intent_id`, `upload_id`, `position`): the current photos (not material; replaced by an edit).
- `app.intent_dispatch` (unique `intent_id`, `routing`, `branch_id`), with the revision it was for and when: the record that a branch was told once per routing, the outbox event's key, never an access grant (ADR-045; the predicate decides every read, part 2).
- Uploads: `merchant_id` nullable, a check that a merchant's purpose has one and a buyer's purpose none; `purpose` gains `request_photo` and `case_evidence` (the contract's `BuyerUploadCreate`; slice 4 adds `offer_photo`); `app.upload_in_use` replaced to count a request's photos, so retention never discards an attached one (FQ40); a `case_evidence` upload is discarded after a day until slice 8 attaches it.
- Expansion only (T59): new tables, a column made nullable, a check and a function replaced.

## 4. The operations and their rules (part 1)

- **`previewIntent`:** the predicate's count for the draft's terms (`eligibleBranches`'s length), naming none (T73); a read limit of its own scope, `intent_preview` (60 reads in 10 minutes per account, `READ_LIMITS`), its turn taken first in a short transaction as `countCatalogRegistrations`' is; a closed added zone answers ZONE_NOT_ACTIVE and counts as a read. Its count and `searchCatalog`'s agree for a demand with no required attribute (R14).
- **`createIntent`** on `runCommand` (T54): the published entry at the version the buyer saw (NOT_FOUND naming `entry_id`, INVALID_REQUEST naming `version`, the contract's `IntentProductInput`; T64; FQ55); every required attribute of the family given (`IntentCreate.requirements`), each value inside its schema (INVALID_REQUEST naming the requirement); at least one active zone (Mes zones plus the added ones; ZONE_NOT_ACTIVE for an added one closed; INVALID_REQUEST naming `extra_zone_ids` when the buyer has no zone at all); photos the caller's own ready `request_photo` uploads (MEDIA_NOT_READY; another's answers as missing, T7); then the predicate: with no branch eligible, NO_ELIGIBLE_BRANCH and nothing written, the draft staying on the phone (ai §7.2); otherwise the request, its first revision, zones and photos, one dispatch row and one outbox event (`intent.dispatched`: the request's and branch's ids alone, T46) per eligible branch, and its receipt. Expiry seven days from the server's clock after the locks (FQ25; T1). Text that looks like contact details isn't refused (spec §4: the app warns, T14).
- **Locks** (ADR-042; ADR-051): a new request locks nothing but its uploads (`lockUploads`, as slice 5v's photos) and reads the catalog's published versions without a lock; an archive racing it either commits first (NOT_FOUND) or after (the request keeps its snapshot, and no branch becomes eligible for it from then: the predicate reads the archive at read time). `updateIntent`, `renewIntent` and `closeIntent` lock the request (`FOR NO KEY UPDATE`, T24's request place), then its uploads, then read the clock (T1). Each race in section 5 has a test on real connections.
- **`getIntent`, `listMyIntents`:** the owner alone (`self`, with the budget, T8); anyone else NOT_FOUND (T7). State read at read time: `active` past `expires_at` reads `expired` (T1). Photos through signed read URLs, an hour (T14). `eligible_branches` the predicate's count now; `offers_received` 0 until slice 4.
- **`updateIntent`** (`If-Match`, VERSION_CONFLICT): a material edit (product, requirements, condition, quantity, warranty, alternatives) makes a new revision, refused with NO_ELIGIBLE_BRANCH and nothing changed when no branch is eligible for it; added zones dispatch only to branches newly eligible in this routing (A02); the budget changes no revision and no dispatch (T8); the description and photos aren't material. `reconfirm_offer_ids` and `withdrawn_offer_ids` are empty until slice 4. An expired request answers INTENT_EXPIRED; a reserved, closed, fulfilled or removed one STATE_CONFLICT.
- **`renewIntent`** (`If-Match`, a key): seven days from now; an active or expired request extended, a fulfilled one opened again as a new revision (spec §4); the predicate again, a new routing, a dispatch to every branch eligible now (T26: a renewal routes again); NO_ELIGIBLE_BRANCH changes nothing; reserved, closed or removed STATE_CONFLICT.
- **`closeIntent`** (`If-Match`, a key): `closed`, final; a reserved request STATE_CONFLICT until slice 5's reservation ends; removed always.
- **`createMyUpload`, `getMyUpload`:** the buyer's own uploads (`request_photo`, `case_evidence`), checked by the same worker job as a shop's (`upload.check`); `decide`'s `upload.create` for a person's own purposes; another's id NOT_FOUND (T7).
- **Studio's impact counts:** `open_requests` in the geography's and the switches' previews counts the active, unexpired requests that reach an affected zone (`impactOf`, both modules).
- **A14 in part:** a request keeps its zones' snapshot when a zone is archived; the predicate reaches no archived zone, so no dispatch reaches one.

## 5. Tests first

- **Database** (`tests/src/db/requests.test.ts`): the checks (states, a whole positive budget, a revision never changed, a buyer's upload with no merchant and a shop's with one, a dispatch once per routing and branch), a request's attached photo outliving retention, no expired state stored.
- **The operations** (`tests/src/requests/*.test.ts`, real Postgres, the fake clock): each rule in section 4, with:
    - the honest count: a draft no branch is eligible for previews 0 and `createIntent` answers NO_ELIGIBLE_BRANCH, writing nothing (no request, revision, dispatch or outbox row);
    - dispatch: one row and one event per eligible branch, ids only (a planted budget, phone and name found in no event, T8, T46); a zone expansion dispatches only to the newly eligible; a renewal routes again; no category, shop type or unregistered branch dispatched;
    - T26: a material edit a new revision; the budget alone none (the request's revision and every dispatch unchanged);
    - T1: expiry at the instant, read time, on the server's clock; a renewal from the clock after the lock;
    - races on real connections (`whileHolding`): two edits under one version (one VERSION_CONFLICT); an edit racing a close; `createIntent` racing an archive of its entry;
    - T17: the buyer's Mes zones changing touches no request's zones.
- **The read limit:** `previewIntent` past its scope's limit, its window apart from the counts'.
- **Privacy matrix:** rows for each new operation: the owner (`self`, with the budget, which T8 allows only here), another buyer, each merchant staff role, a guest and each Studio role (NOT_FOUND or UNAUTHENTICATED, never the request); the request active, revised, expired and closed; the scanner's sentinels (budget, phone, name) in no answer but the owner's.

## 6. For the other lanes

- **App:** the request operations on `dev` once part 1 merges (B07, B08); `reference` on `Intent` and `IntentSummary` now, and on leads with part 2 (M05, M06); `previewIntent` may answer 429 like the counts. The promise of `docs/plans/stage-2-read-limits.md` section 3 stands: a limit on a command answers before its transaction or rolled back inside it.
- **Web:** Studio's `open_requests` counts become real in the geography's and the switches' previews; S05 waits for slice 8.
- **`dev`'s people for Gate A** (five test numbers in `DEV_TEST_CODES`, which the founder adds): the steps go in part 2's PR, with CAT-01 to CAT-03.

## 7. Order of commits (part 1)

1. This plan; the record of PR #144's merge; the contract's `reference` (the app lane told its shape).
2. Tests first, migration 0023, the operations, the matrix's rows.
3. Fresh reviews (privacy and concurrency), fixes, `ci`, the PR.
