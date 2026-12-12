# Stage 2, slice 2c: Mes produits and the eligibility predicate (`api/st2-registrations`)

The api lane's slice 2c (`docs/plans/stage-2-api.md` section 5.1), in detail. Sources: cat §5.1 to §5.3, §8.1 to §8.3, §11.1, §12.1, §12.2; ai §7.2, §7.3; spec §4, §9, §18, §26; ux M07, M11; T6, T7, T9, T20, T22 to T24, T54, T55, T59, T60, T64, T65, T73; ADR-040, ADR-042, ADR-044, ADR-045 (approved 2026-12-12), ADR-051, ADR-054; FQ41, FQ53, FQ78. The contract's four operations are already declared (PR #90, `packages/contracts/src/operations/catalog.ts`): `listBranchProducts`, `registerBranchProducts`, `updateBranchProducts` and `countCatalogRegistrations`, planned in `services/api/src/routes.ts` for this slice.

Two ADRs come with it, both reserved by the coordinator (2026-12-12 03:11 UTC) and written proposed in `docs/DECISIONS.md` with this plan: **ADR-052**, stock lines by branch, variant and condition, and **ADR-053**, the branch's registration in T24's lock order. Nothing that builds on either is merged before the founder answers; the founder is asked on decision cards when this plan is pushed.

## 1. Three parts, three PRs

Each part is one PR, reviewed on its own subject, so the privacy boundary (the predicate) gets a review of its own:

1. **Part 1, registrations** (`api/st2-registrations`, migration 0018): the registration table and its rules, stock lines that name a condition (ADR-052, the expand step), the lock order (ADR-053), Mes produits' three operations, a merge that moves registrations and lines condition by condition, the outbox's registration events, the privacy matrix's rows for the three operations. This branch.
2. **Part 2, the predicate** (`api/st2-eligibility`, from `main` after part 1, migration 0019): `app.eligible` and its one TypeScript caller in `services/api/src/authz/`, `countCatalogRegistrations`, the `seller.*` roles planted in the privacy world, cat §8.2's six rows and CAT-01 to CAT-03 tested on the function, and ADR-052's contract step (the old two-column keys dropped, once part 1's code is on `dev`, T59).
3. **Part 3, `dev`'s Stage 2 shops** (`api/st2-stage2-shops`, a seed file like slice 2b's part 4b): synthetic verified shops in Ouagadougou with cat §8.2's registrations and their stock, and the shops the founder plays by test number; applied by `ops seed` only on the founder's own yes and under a `dev` claim (T60).

Slice 2d's migration becomes 0020 (`docs/plans/stage-2-api.md` section 5.2 says 0019; numbers follow merges).

## 2. ADR-052: stock lines by branch, variant and condition

- **Why:** a registration names a condition (cat §11's `branch_products`: "unique branch + product + condition"; the contract's `BranchProduct`), a request accepts new, used or either (spec §4), and slice 5 reserves units from a line. Stage 1's lines (`app.branch_stock`, migration 0011) are keyed by branch and variant only, and T22 says "stock belongs to a branch and a variant", so a used unit could be offered or reserved as new (`docs/plans/stage-2-api.md` section 13, R13).
- **Decision (proposed):** a line is a branch's stock of one variant in one condition. Every existing line and movement is new (Stage 1 recorded only new goods: M11 has no condition). A movement names its line's condition; a merge moves each condition's line to the target's line in the same condition. T22's first bullet reads "a branch, a variant and a condition", pointing at the ADR.
- **Expand, then contract (T59):** part 1's 0018 adds `condition` (`new` or `used`, default `new`, so every existing row is backfilled and Stage 1's code keeps working until part 1's deploys) to `app.branch_stock` and `app.stock_move`, a unique key on branch, variant and condition and the movements' foreign key on it, and replaces the ledger's rules (`app.keep_branch_stock`, `app.branch_stock_moved`, `app.stock_move_applied`, `app.check_merge_moves`) to match a line by all three; Stage 1's two-column primary key, the movements' two-column foreign key and their `(branch_id, variant_id, version_after)` key stay, so until part 2 a branch holds one condition per variant. Part 2's 0019 drops those three and the two defaults, once part 1's code (which names the condition everywhere) runs on `dev`. Nothing is deleted.
- **The contract:** `StockLine` and `StockMovement` gain `condition`; each movement the branch records gains `condition` (optional, `new` when left out, so the app's M11 works unchanged); `listBranchStock` and `listStockMovements` gain a `condition` filter. Additive for Stage 1's clients.
- **Alternatives:** used goods as their own catalog variants (Studio would publish a "used" twin of every variant, against cat §2.1's identity model, and a request for "either" would span two identities); the condition on the registration only, lines untouched (slice 5 could then take a used unit for a new reservation: R13).

## 3. ADR-053: the branch's registration in T24's lock order

- **Why:** ADR-042 asks a slice that locks another object for an ADR first. A registration (`app.branch_product`) races a variant's archive or merge (2b's `archiveCatalogEntry`, Stage 1's `mergeVariants`), another change of itself (two staff, two batches), and later an offer's draft and submission (slice 4) and a reservation (slice 5), which must read it active.
- **Decision (proposed):** the registration comes after the catalog variant and before branch stock and pool: campaign, request, offer, catalog proposal, catalog variant, branch registration, branch stock and pool, catalog entry, catalog version, category, catalog image, reservation, purchase, pickup credential, finance rows. Several in code-point order of their ids (`COLLATE "C"`). As built in part 1: a registration batch takes its variants `FOR SHARE` (as a stock movement does, ADR-040), then the registrations it changes `FOR NO KEY UPDATE`, and reads each variant's entry status after the locks; a change batch takes the registrations' variants `FOR SHARE`, then the registrations; a merge, holding both variants `FOR UPDATE`, takes the duplicate's and the target's registrations, then the lines (ADR-040), then the entry (ADR-051); an archive already holds the variant `FOR UPDATE`, so a registration waits for it and then finds it archived. Slice 2d's approval with consent (the proposal first, then the variant, then the registration) and slice 4's offer (request, offer, variant, registration `FOR SHARE`, line) fit the same order.
- **Alternatives:** the registration after the line (an offer would have to take the line before knowing its registration is active); an advisory lock per branch (coarser, and a merge would take one per branch).
- `docs/INVARIANTS.md` T24's first bullet names the registration once this is approved.

## 4. Part 1: migration 0018 (`db/migrations/0018_branch_products.sql`)

- **`app.branch_product`:** `id` (`bpr_…`), `branch_id`, `variant_id` (Stage 1's `app.variant`, whose id is the catalog entry's), `condition`, `state` (`active`, `paused`, `removed`), `availability` (`unknown`, `available`, `unavailable`), `confirmed_at`, `registered_at`, `registered_by` (the staff grant), `updated_at`, `version`. One row per branch, variant and condition that isn't removed (a partial unique index), so a removed one stays for history and registering again makes a new row (the contract's `BranchProductRemove`). Never deleted or truncated.
- **`app.keep_branch_product`:** made `active` at version 1 by a branch's staff; afterwards only `state`, `availability`, `confirmed_at`, `updated_at` and `version` change (one at a time), except a merge's move of `variant_id` to its target (checked against `app.variant_merge`); `removed` is final; a registration of a variant that isn't active (merged, or archived by FQ78) may only be removed.
- **The insert's backstops:** the variant's catalog entry is published and not archived, of kind `variant` (a family is never registered, FQ53), and its latest published version allows the condition (`conditions`); the branch's merchant is the grant's. Read under the locks of section 3.
- **Stock:** ADR-052's expand step (section 2).
- **The outbox:** `branch_product.registered`, `branch_product.changed` (state or availability; ids, the state and availability only), for slice 3's recheck (cat §12.2); the audit trail each batch's rows. A merge's `variant.merged` already exists; its payload gains the registrations it moved.
- **Indexes:** a branch's registrations by state and availability (Mes produits' filters), and by variant (part 2's predicate and counts).

## 5. Part 1: the operations

- **`listBranchProducts`** (`branch.read`: the owner and the branch's staff): by the variant's latest published title (folded), then condition, then id, a keyset cursor; filters `state` and `availability`; each with its variant's card summary and approved image (2p's `shownImageSql`), `variant_status` (`archived` once archived or merged). Another branch's, or a missing one, NOT_FOUND (T7).
- **`registerBranchProducts`** (a new `catalog.register` rule in `authz/decide.ts`, beside `catalog.propose`: `CATALOG_TASKS`, FQ41's reading; the branch's other staff FORBIDDEN, anyone else NOT_FOUND): one command (T54) with its `Idempotency-Key` for the whole batch; the receipt keeps the batch's answer, so a retry returns it and registers nothing twice (CAT-10, cat §12.1). Each row, in order: `family` (a family's id), `not_published` (no such entry, a draft, or one the caller can't see), `archived`, `condition_not_allowed`, else `registered` (new, active, the availability sent or `unknown`, `confirmed_at` now; also when the branch's earlier registration in that condition was removed, since registering again makes a new row) or `unchanged` (already active or paused in that condition, its availability included: `updateBranchProducts` resumes or changes it). Rows are independent: one rejected row writes nothing for itself and the rest go on (cat §12.1). The selection's `uniqueItems` and a variant twice in one condition: INVALID_REQUEST `selections`.
- **`updateBranchProducts`** (the same rule): each change with `expected_version`; `pause` (active → paused), `resume` (paused → active), `confirm` (`confirmed_at` now), `set_availability`, `remove` (→ removed, final); a version moved `version_conflict`; a removed one `removed`; on an archived or merged variant, anything but `remove` is `archived`; asking for the state it has, `unchanged`. One registration twice INVALID_REQUEST `changes`. A pause, unavailability or removal stops new demand at once, because the predicate reads it (part 2); it changes no reservation or receipt (cat §5.3; CAT-06) and no catalog version.
- **Merges** (`services/api/src/studio-merge.ts`): the duplicate's registrations move to the target in the merge's command, condition by condition; where the branch already has the target registered in that condition, the duplicate's becomes `removed` and the target's keeps its own state (the narrower reading: a merge never grants a branch demand it didn't have). The preview counts them (`affected`), and a change since the preview answers PREVIEW_STALE as a new line does.
- **Answers:** every write's answer and every read as the contract's `BranchProduct`; `server_time` on the batch.

## 6. Part 2: the predicate and the counts (`api/st2-eligibility`)

- **`app.eligible(branch, terms)`**, one SQL function (ADR-045), `STABLE`, reading at the caller's statement time, over a demand's terms: the identity (a family or a variant, with the version named), the required attributes (key, type, value and, for a number, the comparison the request stored), the condition (`new`, `used`, `either`), the accepted zones, and whether the demand is open. True only when every term of cat §8.1 holds, in the repository's words:
    - the merchant's verification permits `answer_requests` (approved, or restricted keeping it: Stage 1's S03);
    - the branch is active, not suspended (`app.branch_suspended`), with `requests` available there (`app.feature_available`);
    - its zone is active, in an active locality, and among the accepted zones;
    - the demand is open;
    - an `active`, not `unavailable` registration at the branch of a variant whose entry is published and not archived, compatible with the identity (the variant itself or what it was merged into, cat §11.1; for a family, any of its variants), whose latest published version states every required attribute and satisfies it (a choice equal, a boolean equal, a number by its comparison; a value not stated never satisfies, cat §8.1), in a condition the demand accepts.
- **Its one caller,** `services/api/src/authz/eligibility.ts`: `eligibleBranches(tx, terms)` and `isEligible(tx, branch, terms)`, nothing else re-implements a term (T6). Slices 3 and 4 call it at every demand surface; part 2 only tests it.
- **`countCatalogRegistrations`** (a signed-in buyer): per id, the distinct branches in the buyer's Mes zones and the request's added zones for which the predicate's branch-side terms hold (merchant, branch, zone, switch, registration, entry), counted from records (T73); an unpublished id counts zero (T7); an added zone not active ZONE_NOT_ACTIVE. Written once beside the predicate, from the same terms, so slice 3 can test that it agrees with `previewIntent`'s count for a demand with no required attribute.
- **The roles** (`tests/src/privacy/world.ts`): `seller.category_only`, `seller.registration_paused`, `seller.unavailable`, `seller.attribute_unknown`, `seller.wrong_condition`, `seller.wrong_zone`, `seller.version_ineligible`, `seller.merchant_unapproved`, each a branch planted with that one difference from an eligible one; part 2 tests each against the function (false) and the eligible one (true); slices 3 and 4 deny each on every surface as it lands. `seller.registration_pending` joins with slice 2d.
- **ADR-052's contract step:** 0019 drops the two-column keys and the defaults (section 2).

## 7. Part 3: `dev`'s Stage 2 shops

- `db/seed/stage2_shops.sql`: verified shops in Ouagadougou on the synthetic catalog (slice 2b's part 4b): the 43″ Wi-Fi new in Gounghin; a 43″ whose Wi-Fi isn't stated; a 32″ only; a used television only; an electronics shop with no television; the 43″ in another zone; each with stock lines in its condition; and the shops the founder plays by test number, named in the PR. Names, numbers and addresses synthetic (T60). Applied with `ops seed` from `main`'s head, on the founder's own yes, under a `dev` claim.

## 8. Tests first

- **Database** (`tests/src/db/branch-products.test.ts`): one row per branch, variant and condition not removed; removed final and kept; a family, a draft, an archived entry and a condition the version doesn't allow refused at insert; only the merge moves a variant; no delete or truncate. Stock (`tests/src/db/stock.test.ts` gains): a used line beside nothing; a movement on the new line never touches a used one; the old rows read `new`; a merge's movements balance per branch and condition.
- **Operations** (`tests/src/catalog/branch-products.test.ts`): registering each rejection's case and a mixed batch (partial success, rows in order); a retry with the same key returns the first answer and writes nothing (CAT-10); the same key with another body IDEMPOTENCY_MISMATCH; CAT-05 (two branches, one variant: two registrations, one entry, one image); each change and its version conflict; CAT-06's first half (a pause, unavailability or removal changes no catalog version); a clerk allowed, a cashier refused, another branch's staff and a buyer NOT_FOUND; the list's order, filters and cursor; an archive racing a registration and a merge racing a batch on real connections (ADR-053); a merge moving registrations and lines per condition, and its collision rule.
- **Privacy:** the matrix's rows for the three operations as every role; the scanner's whitelist gains `BranchProduct`, `BranchProductPage` and `BranchProductBatch` with their results.
- **Part 2's** (`tests/src/authz/eligibility.test.ts`): cat §8.2's six rows; CAT-01 (categories alone grant nothing), CAT-02 (only compatible, active, available registrations in accepted zones), CAT-03 (a required attribute unknown or wrong, a wrong condition); a family request and a merged variant; each `seller.*` role false and its eligible twin true; each branch-side term turned off one at a time (verification, suspension, switch, zone, locality); the counts agree with the function.

## 9. Readings, noted in the PR

- A registration of a variant whose family is archived is allowed: FQ78 keeps an archived family's variants published, and `CatalogEntryStatus` says a published entry takes registrations.
- A suspended branch, or one whose merchant isn't approved, may still register (Mes produits is part of onboarding, cat §5.1); it sees no demand until the predicate holds.
- A merge's collision keeps the target's registration as it was (section 5).
- Registrations don't expire in Stage 2; `confirmed_at` is shown, not enforced (no source sets a window).
- Registering a paused registration again leaves it paused (`unchanged`): the contract's `unchanged` covers an active one, and resuming is `updateBranchProducts`' explicit `resume` (cat §5.2).
- A copy to another branch (cat §5.3) is the app's: a second batch at the other branch after the staff member reviews it.

## 10. For the other lanes

- **App:** Mes produits' three operations on `dev` once part 1 merges, `countCatalogRegistrations` once part 2 merges, and the Stage 2 shops once part 3 is applied (through the coordinator). M11's stock operations gain an optional `condition` (new when left out) and show `condition` on lines and movements; nothing changes for the app until its frames show used stock.
- **Web:** nothing to build; Studio's merge preview counts the registrations it moves (an `affected` count, additive).

## 11. Order of commits

1. This plan, ADR-052 and ADR-053 proposed; the founder's cards.
2. Tests first for 0018 (database), then 0018.
3. The contract's stock additions (ADR-052), `openapi.json`, then the ledger's code (`stock-ledger.ts`, `stock.ts`, `studio-merge.ts`) naming the condition.
4. The three operations, `decide.ts`'s rule, `routes.ts`, the matrix and scanner rows.
5. The fresh reviews (general and privacy-and-security), fixes, the PR, the founder's card; then parts 2 and 3 from `main`.
