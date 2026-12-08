# Stage 1, api lane: geography, accounts, merchants, catalog and stock

Written on 8 December 2026 by the api thread, after the founder passed Gate 0 (20:06 UTC, in the app thread) and said to start Stage 1. The scope is `docs/MILESTONES.md`, Stage 1, "api": spec §2, §9, §18, §26 and §19's market, catalog and verification queues. Each lane writes its own Stage 1 plan, `docs/plans/stage-1-<lane>.md`, and the api lane keeps the index, `docs/plans/stage-1.md`, with the order across lanes and Gate A's parts (agreed through the coordinator, 20:08 UTC). The app lane writes handoff 2 for all three lanes.

**Who edits this file:** the api thread. The other lanes ask for changes through the coordinator, or under "Needs from the other lanes" in `docs/PROGRESS.md`.

## 1. Where it starts

- **On `main`** (Stage 0; `docs/JOURNAL.md` sections 1.1 and 1.2):
    - the database: `db/bootstrap.sql`, the migration runner, migrations 0001 to 0004 (`app.locality`, `app.zone`, `app.app_user`, `app.user_phone`, `app.buyer_zone` and the sign-in's tables), row-level security with no policy on each (T15);
    - the API (`services/api`): the phone sign-in, sessions, Studio's second factor, `GET` and `PATCH /v1/me`, `GET /v1/studio/overview`; the authorization module (`authz/decide.ts`) and the projections (`authz/projections.ts`); the time module and the dev clock;
    - `@monbro/domain`'s time windows and campaign money (SP3);
    - the privacy matrix and the leak scanner (`tests/src/privacy/`), green on the API's 10 operations;
    - `dev` on Fly and Supabase, deployed by `deploy-dev` on every merge to `main`, with the Supabase probe after each deploy (24 checks).
- **The contract** (`packages/contracts`, PR #6) already holds every Stage 1 operation: 52 operations and 134 schemas, with the specs' fixtures behind the Prism mock. The app and web lanes build on the mock first and move each flow to `dev` as this lane lands its routes.
- **What the other lanes asked for, in order** (the coordinator, 2026-12-08):
    - the app lane (20:09 UTC): (1) geography and the buyer's profile; (2) Pro registration and verification; (3) catalog and stock; (4) staff (`docs/plans/stage-1-app.md` on `app/st1-plan`, section 2);
    - the web lane (20:11 UTC): (1) Studio's geography (S01); (2) catalog review and merges (S02); (3) verification (S03); (4) switches and staff (S14) (`docs/plans/stage-1-web.md` on `web/st1-plan`).
- **The web lane's contract gaps** (its plan, section 7; answered through the coordinator at 20:3x UTC): items 1 to 4 below are slice 2; enforcement after approval and appeals (spec §19) go to Stage 8, with spec §19's remaining queues; request-information on a catalog proposal is FQ33.

## 2. The slices, in order

One branch and one PR per slice, each from `main`, each through `CLAUDE.md`'s loop: the slice's plan pasted in the PR, the tests first from the spec, run against Postgres as each role of the privacy matrix, a fresh review, and the specialist reviews `docs/GITHUB.md` step 3 names. "Freeze" marks a CI-configuration PR (T58; `docs/MILESTONES.md`, "Lanes").

The order follows the app lane's, because its screens need the routes in that order. The web lane's S02 then moves to `dev` after S03 (slice 5 before 6) and stays on the mock until then.

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `api/st1-plan` | This plan; the index, `docs/plans/stage-1.md`; FQ33 in `docs/QUESTIONS.md` | | Merged |
| 2 | `api/st1-contract` | **The contract's Stage 1 gaps**, before any route, so that the other lanes build on the mock at once (section 3) | | Merged; Studio's smoke tests green; the web lane told |
| 3 | `api/st1-geography` | **Geography and the buyer's profile, with Studio's geography** (section 4) | Slice 2 | The routes green on `dev`; the app lane and the web lane told |
| 4 | `api/st1-uploads` | **Uploads, Storage and the worker** (section 5) | The founder's Supabase secret (section 8, item 1); slice 2 | An upload's whole path on `dev`: signed, put, checked, stripped, read through a short-lived URL; the probe green |
| 4b | `api/st1-uploads-ops` | **Freeze.** `ops.yml`'s new script and its secret, if slice 4 needs one (section 5) | Slice 4 | Merged; the script run once on `dev` |
| 5 | `api/st1-merchants` | **Merchants, branches and verification, with Studio's S03** (section 6) | Slices 3 and 4 | The routes green on `dev`; the app lane and the web lane told |
| 6 | `api/st1-catalog-stock` | **The catalog and the stock ledger, with Studio's S02** (section 7) | Slice 5; FQ33's answer or its default | The routes green on `dev`; a money and concurrency review on the ledger |
| 7 | `api/st1-staff-switches` | **Staff grants and capabilities, and feature switches, with Studio's S14** (section 8) | Slices 5 and 6 | The routes green on `dev`; A14 in part |

After slice 7, the api lane's part of Stage 1 is done. Gate A comes after Stage 2 (`docs/MILESTONES.md`); the index says what Stage 1 brings to it.

## 3. Slice 2, the contract's gaps (`api/st1-contract`)

What the web lane found, as answered (2026-12-08), and anything this lane finds while writing the slices' tests first:
1. `getStudioCatalogProposal`, `GET /v1/studio/catalog/proposals/{proposal_id}`, for Studio's deep links (ux §01), shaped like `getStudioVerification`.
2. Distinct error codes where one STATE_CONFLICT had two causes (`param` names a field, so it can't carry a cause):
    - `PREVIEW_STALE`: the preview expired, or its target changed since (`applyGeographyChange`, `mergeVariants`, `applyFeatureSwitch`);
    - `UNITS_COMMITTED`: the duplicate has units reserved or pooled (`previewVariantMerge`, `mergeVariants`; T22);
    - `PAID_JOINS_LOCKED`: paid joins outside `dev` before the partner's evidence (T44), at `previewFeatureSwitch` as well as `applyFeatureSwitch`.
    STATE_CONFLICT stays for an object already decided.
3. `scope_name` on `FeatureSwitch`, `FeatureSwitchPreview` and `FeatureSwitchChange` (Studio's audience only), and `listStudioMerchants`, `GET /v1/studio/merchants`: a search by name, each merchant with its branches, for S14's picker. Its route lands in slice 7.
4. `environment` (`"dev"` or `"prod"`) on `StudioOverview`, so that Studio can say paid joins are simulated on `dev`.

Each change keeps `apps/studio`'s smoke tests green (they run against the mock in `ci`'s `web-smoke`), and its fixtures follow. Tests: the contract's own (`pnpm --filter @monbro/contracts test`), the mock's, and `openapi:check`.

## 4. Slice 3, geography and the buyer's profile (`api/st1-geography`)

- **Routes:**
    - public: `listLocalities`, `listZones` (an inactive locality: LOCALITY_NOT_ACTIVE), `listCategories`;
    - the buyer: `getMe`, `updateMe` (name, city, optional interests: spec §2's order, phone → name → city → Mes zones → interests), `replaceMyZones` (`PUT /v1/me/zones`: locality, distinct active zone ids, the profile's version);
    - Studio: `listStudioLocalities` and `listGeographyChanges` (admin and support), `previewGeographyChange` and `applyGeographyChange` (admin); `getStudioOverview` gains its real counts.
- **Migration 0005:** the buyer's profile fields, categories (`category`, with `category_schema` left to slice 6), the geography's version and its change history (actor, reason, preview, effective time).
- **The rules, tested first:**
    - T17: changing Mes zones changes future browsing and new requests only (the requests, memberships and reservations that keep snapshots come in later stages; this slice's test pins that `replaceMyZones` touches nothing but `buyer_zone` and the profile's version);
    - one active zone per branch (spec §2) is slice 5's constraint; here, a zone belongs to one locality, and an archived zone takes no new activity but stays readable for history (T59);
    - a geography change is previewed (the branches and buyers it affects), then applied with a reason, versioned and audited (spec §19, S01); an expired preview or a moved geography answers PREVIEW_STALE;
    - a guest's temporary zones stay on the phone (the app lane's slice 3): the public reads need no account and say nothing about anyone.
- **Privacy matrix:** a row per route, as a guest, a buyer, another buyer, staff and each Studio role; the scanner's audiences `public`, `self` and `studio`.
- **`dev`:** `db/seed/` gains Ouagadougou and its four zones from the specs' fixtures (Gounghin, Pissy, Ouaga 2000, Patte d'Oie), synthetic and labelled (T60), applied by `ops seed` from `main` once `ci` has passed. Whether a locality is open is Studio's switch: the founder opens Ouagadougou from S01 on `dev`.

## 5. Slice 4, uploads, Storage and the worker (`api/st1-uploads`)

- **Routes:** `createUpload` (a signed upload URL for one pending object, for the caller and that merchant: ADR-010, T15), `getUpload` (its state: pending, checking, ready, refused). `createDocumentReadUrl` (Studio, S03) uses the same module in slice 5.
- **The worker** (`services/api/src/worker.ts`, `docs/TECH-DESIGN.md` sections 2 and 6): the image's second Fly process group, `worker`, on `monbro-api-dev`. Its first job checks an upload's type and size, strips its metadata and location (T14), and makes the derivatives; a merchandising photo's go to the public bucket, everything else stays private. A job is idempotent and never holds a database lock across a call to Storage (T24).
- **Storage on `dev`:** two buckets, `private` and `public` (derivatives only), made by an `ops` script, never by hand. The API reaches Storage with a Supabase secret key held only as a Fly secret on `monbro-api-dev` (section 8, item 1).
- **The probe** gains: no bucket is public but the derivatives' one, which holds only derivatives; the publishable key still lists no bucket and reads no object (T15). Today's check, "Storage lists no bucket to the publishable key", must keep passing with the two buckets, since row-level security has no policy.
- **Tests first:** a signed URL is the caller's and that merchant's only (another merchant's upload answers NOT_FOUND, T7); a replay with the same key signs a fresh URL for the same pending object (T54); a file of the wrong type or size is refused and never readable; an image's EXIF and GPS are gone before anyone else can read it; a read URL expires; no URL, key or object path reaches a log (the scanner).
- **Reviews:** privacy and security, and a general one.
- **Slice 4b** (freeze), only if the bucket script needs a secret that `ops.yml` doesn't hand any job yet: the script's job in `ops.yml` and `tools/ci/ops_steps.py`, in its own CI-configuration PR.

## 6. Slice 5, merchants, branches and verification (`api/st1-merchants`)

- **Routes:**
    - Espace Pro: `getMyPro`, `createMerchant`, `getMerchant`, `updateMerchant`, `createBranch`, `getBranch`, `updateBranch`, `submitVerification`;
    - Studio (admin; support reads with masking): `listStudioVerifications`, `getStudioVerification`, `createDocumentReadUrl`, `decideVerification`.
- **Migration 0006:** `merchant`, `branch` (its zone, address and hours; one active zone per branch, spec §2), the owner's `staff_grant` (slice 7 adds the other roles), `verification` with its states (draft, submitted, needs information, approved, restricted, rejected), its decisions (actor, reason, scope, timestamps, evidence pointers: spec §19) and the permitted activities. Campaign eligibility is a separate record, never implied by approval (spec §18).
- **The rules, tested first:**
    - every command names its merchant or branch, and the server checks the actor's grant (T20); a merchant the caller can't see answers NOT_FOUND (T7);
    - a submission with something missing answers VERIFICATION_INCOMPLETE with each item; one that needs information is resubmitted; a decided one answers STATE_CONFLICT;
    - a decision names its permitted activities, and a restriction names the capability it restricts;
    - a document is read only through a short-lived URL issued after the check, for that operator and that document (T14); support sees the verification masked (T13);
    - a branch's address and hours are public on its storefront later; its phone, documents and the owner's identity never are (T9).
- **Privacy matrix:** the owner, another merchant's owner, a buyer, a guest, and each Studio role. The scanner's new audiences: `merchant_self`, `studio`, and the branch's public projection (no route yet, but its whitelist is written and tested).
- **Reviews:** privacy and security, and a general one.

## 7. Slice 6, the catalog and the stock ledger (`api/st1-catalog-stock`)

- **Routes:**
    - public: `searchVariants`, `getVariant`;
    - Espace Pro: `proposeVariant`, `listCatalogProposals`, `listBranchStock`, `recordStockMovement`, `listStockMovements`;
    - Studio (admin): `listStudioCatalogProposals`, `getStudioCatalogProposal`, `decideCatalogProposal`, `previewVariantMerge`, `mergeVariants`.
- **Migration 0007:** `product`, `variant` (brand or grade, pack count, net amount, unit; the saleable unit), `category_schema`, `alias`, the unique verified equivalence key, catalog proposals; `branch_stock` (on-hand, free, reserved; pools come with Plans d'offre in Stage 6), `stock_move` (delta, reason, idempotency key). Constraints refuse negative free or on-hand stock (T22).
- **The rules, tested first:**
    - receiving or counting appends a reasoned movement and raises free and on-hand together; a shelf sale lowers both (spec §9);
    - a retried command with the same key and body returns the first answer; with a changed body, 409 (T54);
    - concurrent movements on one line serialize under the line's lock, in T24's order, and the last unit goes once (a race test with real concurrent connections);
    - a merge previews its branches, lines and units; with units reserved or pooled, UNITS_COMMITTED; applied, the duplicate points at the target, at each branch a `merge_out` and a `merge_in` move its units through the ledger, and no history or agreement changes (spec §19, §26; T59);
    - a proposal is accepted as a new variant, matched to an existing one, or rejected with a reason (FQ33's default); a decided proposal answers STATE_CONFLICT.
- **`dev`:** `db/seed/` gains the specs' fixtures' categories, products and variants (rice, televisions), synthetic and labelled (T60).
- **Privacy matrix:** a manager, a cashier and a sales clerk of the branch (with slice 7's roles, written as pending cells until then), another merchant, a buyer, a guest, each Studio role.
- **Reviews:** money and concurrency (the ledger), and a general one.

## 8. Slice 7, staff, capabilities and feature switches (`api/st1-staff-switches`)

- **Routes:**
    - Espace Pro: `listStaffGrants`, `inviteStaff`, `acceptStaffGrant`, `revokeStaffGrant`;
    - Studio: `listFeatureSwitches`, `previewFeatureSwitch`, `applyFeatureSwitch`, `listFeatureSwitchChanges`, `listStudioStaff`, `listStudioMerchants`.
- **Migration 0008:** the other staff roles and their branch scope; `feature_switch` by locality, zone, merchant and branch, with its change history.
- **The rules, tested first:**
    - each role's capabilities per branch, resolved by the server for every action (spec §18; T20): a sales clerk only at an assigned branch, a cashier only for theirs, a manager within scope, finance only what it's allowed; switching branch on the phone grants nothing;
    - an invitation names a phone number and says nothing about whether it has an account (T21); it is accepted only by that number's account; no SMS goes to anyone (FQ11's provider isn't chosen; the invitee sees it after signing in); a revoked grant ends at once and is archived for audit (spec §26);
    - a feature is available at a branch only when its locality's switch is on and no switch on its zone, merchant or branch is off; every route that offers a switchable feature asks `decide`, never its handler (T6);
    - paid joins stay off outside `dev` until the partner's evidence is in: PAID_JOINS_LOCKED at preview and apply (T44);
    - A14 in part: a branch suspended or a zone deactivated stops new activity, keeps existing access, and gives buyers a way forward (the transactions come in Stage 2).
- **Privacy matrix:** every role above at its own branch, at another branch, at another merchant; a buyer; a guest; each Studio role.
- **Reviews:** privacy and security, and a general one.

## 9. Risks

| # | Risk | What it would cost | What this plan does |
|---|---|---|---|
| R1 | **Storage and the probe.** Two buckets arrive on `dev`, one of them public for derivatives. The probe's "lists no bucket" must still hold for the publishable key, and a public bucket's objects are served past row-level security | The probe fails after slice 4's deploy, or a private file becomes public | The probe's new check names the one public bucket and refuses any other; a test puts a private object and asks for it with the publishable key and without a URL; the derivatives' bucket only ever receives the worker's output |
| R2 | **The worker in the image.** The API's image check refuses another command (slice 8a), and the deploy checks every Machine's digest and health | The worker can't deploy, or `deploy-dev` fails on its Machine | Slice 4 changes `infra/api/fly.toml` (process groups `app` and `worker`), the image's allowed commands, and `tools/ops/src/deploy.ts`'s Machine checks together, with their tests; the worker has no HTTP service, so its health is its process |
| R3 | **A contract change breaks Studio's smoke tests**, which the api lane can't edit (PR #9's lesson) | `ci` red on `main` for the web lane | Slice 2 runs `web-smoke` before pushing; additions only; anything that changes an answer's shape goes to the web lane first, through the coordinator |
| R4 | **Concurrency in the ledger.** Stock races, merges during movements | A unit counted twice, or a negative line | T24's lock order written once in the ledger module; race tests with real connections against Postgres 17.11; a money and concurrency review |
| R5 | **Leaks through new audiences** (merchant, staff, Studio) | A buyer's phone or a document path reaches a shop or a log | A whitelist per audience, the scanner with planted sentinels on every new route (T9, T58); privacy reviews on slices 4, 5 and 7 |
| R6 | **Migrations on `dev`** run on every merge (`deploy-dev`'s `migrate`) | A broken migration stops `dev` | Each migration expands only (T59), runs in `ci` from 0001 on a fresh database, and again on a copy at 0004 before merge |
| R7 | **A product question inside a slice** (for example FQ33) | A slice stops | `docs/QUESTIONS.md` first; otherwise a new FQ with a default, reserved through the coordinator, and the safest reversible reading built |
| R8 | **Seeds that look real** | Synthetic data mistaken for a shop or a price | Seeds come from the specs' fixtures only, labelled in their names; never a real merchant (T60) |

## 10. What's needed from the founder

1. **Before slice 4: a Supabase secret key for `dev`'s Storage.** Slice 4's PR gives the exact steps, checked against Supabase's documentation on the day. The likely step: in `monbro-dev`, Project Settings → API Keys → create a secret key named "Mon Bro API dev", then add it to the GitHub environment `dev` as `SUPABASE_SECRET_KEY`; an `ops` script then sets it on `monbro-api-dev` without printing it. Nobody pastes it in a chat.
2. **FQ33** (asking a shop for more information about a proposed product, F50), before slice 6 merges; its default stands until then.
3. **Studio on `dev`:** opening Ouagadougou from S01 once slice 3 is deployed, and trying each Studio queue as its slice lands, with the steps in each PR.
4. **M02 on `dev`:** a blank test picture as the document, never a real identity document (the app lane's plan, section 5).
5. Nothing else in GitHub, Fly, Expo or Apple for the api lane's Stage 1.

## 11. Design handoff

None from this lane. Handoff 2 is the app lane's (`docs/design/handoff-2/brief.md` on `app/st1-plan`), for all three lanes; it includes 22 of Studio's Stage 1 states from the web lane's list.
