# Stage 1, api lane: geography, accounts, merchants, catalog and stock

Written on 8 December 2026 by the api thread, after the founder passed Gate 0 (20:06 UTC, in the app thread) and said to start Stage 1. The scope is `docs/MILESTONES.md`, Stage 1, "api": spec §2, §9, §18, §26 and §19's market, catalog and verification queues. Each lane writes its own Stage 1 plan, `docs/plans/stage-1-<lane>.md`, and the api lane keeps the index, `docs/plans/stage-1.md`, with the order across lanes and Gate A's parts (agreed through the coordinator, 20:08 UTC). The app lane writes handoff 2 for all three lanes.

**Who edits this file:** the api thread. The other lanes ask for changes through the coordinator, or under "Needs from the other lanes" in their own `docs/progress/<lane>.md` (ADR-037).

## 1. Where it starts

- **On `main`** (Stage 0; `docs/JOURNAL.md` sections 1.1 and 1.2):
    - the database: `db/bootstrap.sql`, the migration runner, migrations 0001 to 0004 (`app.locality`, `app.zone`, `app.app_user`, `app.user_phone`, `app.buyer_zone` and the sign-in's tables), row-level security with no policy on each (T15). No table yet for command receipts, audit events or outbox events (T54);
    - the API (`services/api`): the phone sign-in, sessions, Studio's second factor, `GET` and `PATCH /v1/me`, `GET /v1/studio/overview`; the authorization module (`authz/decide.ts`) and the projections (`authz/projections.ts`); the time module and the dev clock;
    - `@monbro/domain`'s time windows and campaign money (SP3);
    - the privacy matrix and the leak scanner (`tests/src/privacy/`), green on the API's 10 operations, with three audiences (`everyone`, `self`, `studio`) and nine staff roles pending "Stage 1" (`matrix.ts` `PENDING`);
    - `dev` on Fly and Supabase, deployed by `deploy-dev` on every merge to `main`, with the Supabase probe after each deploy (24 checks). `ops seed` applies the files of `db/seed/`, which doesn't exist yet.
- **The contract** (`packages/contracts`, PR #6) already holds every Stage 1 operation but the ones slice 2 adds: 52 operations and 134 schemas, with the specs' fixtures behind the Prism mock. The app and web lanes build on the mock first and move each flow to `dev` as this lane lands its routes.
- **What the other lanes asked for, in order** (the coordinator, 2026-12-08):
    - the app lane (20:09 UTC): (1) geography and the buyer's profile; (2) Pro registration and verification; (3) catalog and stock; (4) staff. Its plan (`docs/plans/stage-1-app.md` on `main`, PR #36, slice 7) also asks for a public preview of a branch's storefront, served by the API so that no whitelist lives in the app (T9);
    - the web lane (20:11 UTC): (1) Studio's geography (S01); (2) catalog review and merges (S02); (3) verification (S03); (4) switches and staff (S14). Its plan (`docs/plans/stage-1-web.md` on `main`, PR #37) now takes verification (S03) before catalog (S02), in this lane's order.
- **The web lane's contract gaps** (its plan, section 7; answered through the coordinator at 20:33 UTC): items 1 to 4 of section 3 below are slice 2; enforcement after approval (restricting an approved merchant) and appeals (spec §19) go to Stage 8, with spec §19's remaining queues; request-information on a catalog proposal is FQ33.

## 2. The slices, in order

One branch and one PR per slice, each from `main`, each through `CLAUDE.md`'s loop: the slice's plan pasted in the PR, the tests first from the spec, run against Postgres as each role of the privacy matrix, a general review and a privacy-and-security review (`docs/GITHUB.md` step 3: every slice here touches authorization, the database or idempotency), and the other specialist reviews named below. "Freeze" marks a CI-configuration PR (T58; `docs/MILESTONES.md`, "Lanes"). Before any `ops` script runs on `dev` (a seed, the Storage script), the api thread claims `dev` through the coordinator and releases it after.

The order follows the app lane's, because its screens need the routes in that order. A catalog proposal and a stock line belong to a merchant's branch, and an upload to a merchant, so merchants come before uploads and both before the catalog: the web lane's S03 moves to `dev` after slice 5 and its S02 after slice 6, on the mock until then.

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `api/st1-plan` | This plan; the index, `docs/plans/stage-1.md`; FQ33 in `docs/QUESTIONS.md` | | Merged |
| 2 | `api/st1-contract` | **The contract's Stage 1 gaps**, before any route, so that the other lanes build on the mock at once (section 3) | | Merged; Studio's smoke tests green; the web and app lanes told |
| 3 | `api/st1-geography` | **Geography and the buyer's profile, with Studio's geography, and the command path every later write uses** (section 4) | Slice 2 | The routes green on `dev`; the app and web lanes told |
| 4 | `api/st1-merchants` | **Merchants, branches, staff roles and their capabilities** (section 5) | Slice 3 | The routes green on `dev`; the app lane told |
| 5a | `api/st1-adr-storage` | **An ADR, documents only:** where `dev`'s Supabase secret key may live (section 6) | An ADR number from the coordinator | The founder's answer recorded |
| 5s | `api/st1-storage` | **Storage's `ops` script and the probe's Storage checks,** in `tools/ops` with their tests on fakes (section 6; `docs/plans/stage-1-storage.md`) | ADR 5a answered | Merged |
| 5b | `api/st1-uploads-ops` | **Freeze.** `ops.yml`'s `storage` job, the probe's key, `deploy-dev.yml`'s probe job (which must equal `ops.yml`'s) and `tools/ci/ops_steps.py`, in one CI-configuration PR | Slice 5s; the founder's secret (section 10, item 1) | Merged; `ops storage` run once on `dev` (its first run is ADR-038's check that Storage takes the secret key), then `ops deploy-api` so the API holds it; the probe green with its Storage checks |
| 5u | `api/st1-uploads` | **Uploads and the worker** (section 6; `docs/plans/stage-1-uploads.md`): migration 0007, `createUpload`, `getUpload`, the worker's process group; the probe's Storage and sign-up checks wired into `ops supabase-probe` | Slice 4; slice 5b done on `dev`; Supabase Auth's sign-ups off (section 10) | An upload's whole path on `dev`; the probe green; the app lane told |
| 5v | `api/st1-verification` | **Verification, branch photos and Studio's S03** (section 6): migration 0008 | Slice 5u | The routes green on `dev`; the app and web lanes told |
| 6 | `api/st1-catalog-stock` | **The catalog and the stock ledger, with Studio's S02** (section 7) | Slice 4; FQ33's answer or its default | The routes green on `dev`; the app and web lanes told |
| 7 | `api/st1-staff-switches` | **Invitations, revocation and feature switches, with Studio's S14** (section 8) | Slices 4 to 6 | The routes green on `dev`; A14 in part; the app and web lanes told |

After slice 7, the api lane's part of Stage 1 is done. Gate A comes after Stage 2 (`docs/MILESTONES.md`); the index says what Stage 1 brings to it.

## 3. Slice 2, the contract's gaps (`api/st1-contract`)

What the other lanes found, as answered on 2026-12-08, and anything this lane finds while writing the slices' tests first:
1. `getStudioCatalogProposal`, `GET /v1/studio/catalog-proposals/{proposal_id}`, for Studio's deep links (ux §01), shaped like `getStudioVerification`.
2. Distinct error codes where one STATE_CONFLICT had two causes (`param` names a field, so it can't carry a cause):
    - `PREVIEW_STALE`: the preview expired, or its target changed since (`applyGeographyChange`, `mergeVariants`, `applyFeatureSwitch`);
    - `UNITS_COMMITTED`: the duplicate has units reserved or pooled (`previewVariantMerge`, `mergeVariants`; T22);
    - `PAID_JOINS_LOCKED`: paid joins outside `dev` before the partner's evidence (T44), at `previewFeatureSwitch` as well as `applyFeatureSwitch`.

    STATE_CONFLICT stays for an object already decided, and leaves the operations where it only meant one of these. Each new code has its message in `packages/contracts/strings/shared.errors.json`.
3. `scope_name` on `FeatureSwitch`, `FeatureSwitchPreview` and `FeatureSwitchChange` (Studio's audience only), and `listStudioMerchants`, `GET /v1/studio/merchants`: a search by name, each merchant with its branches, for S14's picker. Its route lands in slice 7.
4. `environment` (`"dev"` or `"prod"`) on `StudioOverview`, so that Studio can say paid joins are simulated on `dev`.
5. On `Me`, which of the buyer's zones are archived, so that B29 / Mes zones can offer replacements (spec §2: "offer affected users replacement choices"; A14). A field on `Me`, not on the shared `ZoneRef`. (B29 / Récupération nécessaire is account recovery, not this; corrected in `docs/plans/stage-1-contract.md`, the slice's own plan.)
6. A preview of a branch's public storefront for its owner or manager (M20 / Aperçu public; the app lane's ask): the branch's public projection, the same whitelist W03 serves in Stage 2, so that the app never keeps its own (T9). Its route lands in slice 4.

Studio's smoke tests (`apps/studio/e2e`, against the mock in `ci`'s `web-smoke`) use the fixtures `example=pilot` and STATE_CONFLICT only for the second factor's enrolment; slice 2 keeps both and runs `web-smoke` before it pushes. A removed code or a changed shape goes to the web lane first, through the coordinator. Tests: the contract's own (`pnpm --filter @monbro/contracts test`, which checks each code's message), the mock's, and `openapi:check`.

## 4. Slice 3, geography, the buyer's profile and the command path (`api/st1-geography`)

- **The command path (T54),** built once here and used by every later write: an idempotency key's receipt (the same key and body return the original answer; a changed body, 409), the version check (`If-Match`), the locks, the clock read after them (T1), the write with its audit event and its outbox events, then the receipt. Migration 0005 adds the receipts', audit events' and outbox events' tables. Stage 1 writes outbox events but sends nothing: push comes in Stage 5 (FQ12), and a merchant reads a decision about it in M02 meanwhile.
- **Routes:**
    - public: `listLocalities`, `listZones` (an inactive locality: LOCALITY_NOT_ACTIVE), `listCategories`;
    - the buyer: `getMe`; `updateMe` (the name and the interests); `replaceMyZones` (`PUT /v1/me/zones`: the city and Mes zones together, distinct active zones of that locality, the profile's version). Spec §2's order: phone → name → city → Mes zones → interests;
    - Studio: `listStudioLocalities` and `listGeographyChanges` (admin and support), `previewGeographyChange` and `applyGeographyChange` (admin); `getStudioOverview` gains its real counts. S01 names the open localities and zones, not only their counts (the web lane's note, 2026-12-07).
- **Migration 0005** also adds the buyer's profile fields, categories (`category`; `category_schema` comes with slice 6), the geography's version and its change history (actor, reason, preview, effective time).
- **The rules, tested first:**
    - T17: `replaceMyZones` touches nothing but the buyer's city, `buyer_zone` and the profile's version (the requests, memberships and reservations that keep snapshots come in later stages);
    - a zone belongs to one locality; an archived zone takes no new activity but stays readable for history (T59), and the buyers who had it see it archived on `Me` (slice 2, item 5) with the active zones to choose from;
    - a geography change is previewed (the branches and buyers it affects), then applied with a reason, versioned and audited (spec §19, S01); an expired preview or a moved geography answers PREVIEW_STALE; a replayed apply returns its first receipt;
    - a guest's temporary zones stay on the phone (the app lane's slice 3): the public reads need no account and say nothing about anyone.
- **Privacy matrix:** a row per route, as a guest, a buyer, another buyer, and each Studio role. Audiences: `everyone`, `self`, and Studio's split by role where a field is masked for support (T13).
- **`dev`:** a new `db/seed/` with Ouagadougou and its four zones from the specs' fixtures (Gounghin, Pissy, Ouaga 2000, Patte d'Oie), synthetic and labelled (T60), applied by `ops seed` from `main` once `ci` has passed. Whether a locality is open is Studio's switch: the founder opens Ouagadougou from S01 on `dev`.

## 5. Slice 4, merchants, branches, staff roles and capabilities (`api/st1-merchants`)

- **Routes** (Espace Pro): `getMyPro`, `createMerchant`, `getMerchant`, `updateMerchant`, `createBranch`, `getBranch`, `updateBranch`, and slice 2's storefront preview.
- **Migration 0006:** `merchant`; `branch` (its zone, address and hours; one active zone per branch, spec §2); `staff_grant` with spec §18's five roles (owner, manager, sales clerk, cashier, finance), each scoped to branches, valid from and to, archived when it ends (spec §26); the owner's grant made with the merchant; `verification` in its first state, draft. Invitations and revocation are slice 7's routes.
- **Capabilities (T20):** `decide` resolves the actor's grant, role, capability and branch for every merchant action, from here on: a sales clerk only at an assigned branch, a cashier only at theirs, a manager within scope, finance only what it may see. Switching branch on the phone grants nothing. Slice 6's stock commands use it.
- **The rules, tested first:** every command names its merchant or branch and the server checks the grant (T20); a merchant or branch the caller can't see answers NOT_FOUND (T7); a branch has one active zone, in an active locality; the storefront preview carries only the public projection's fields (T9; `PublicStorefront`, `docs/plans/stage-1-contract.md` item 6): a branch's address, hours, categories and standing, under its own opaque `public_id` (a column of `branch`), never its phone, documents or the owner's identity; the business name, branch name, address and landmark refuse text holding a phone number (INVALID_REQUEST naming the field; T13), tested with a planted number in an address that no answer, preview or log may carry.
- **Privacy matrix:** these roles leave `PENDING`, with grants made in the tests' own data: `staff.owner`, `staff.manager`, `staff.finance`, `seller.eligible_branch`, `seller.competing_branch`, `cashier.branch`, `cashier.other_branch`. Audiences: the merchant's own (by role), and the branch's public projection.

## 6. Slice 5, uploads, Storage, the worker and verification (`api/st1-uploads`, then `api/st1-verification`)

- **Update 2026-12-10:** after 5s and 5b, slice 5 is two PRs: 5u, uploads and the worker (`docs/plans/stage-1-uploads.md`, migration 0007), then 5v, verification, branch photos and S03 (migration 0008, its own plan). The catalog's migration becomes 0009 and the staff's 0010.

- **Before it, an ADR (slice 5a, documents only): ADR-038.** `docs/TECH-DESIGN.md` section 11 kept Supabase's service key "only in Fly secrets". But the probe's Storage checks (a test object, the controls that show a refusal would have seen something, ADR-010's expiry check, a probe user; `tools/ops/src/supabase-probe.ts`) and the `ops` script that makes the buckets need it on the runner. ADR-038 proposes a Supabase secret key (`sb_secret_…`, not the legacy `service_role` key) for `dev`, in the GitHub environment `dev` as `SUPABASE_SECRET_KEY`, given only to the `ops` scripts `storage` (which makes the buckets and stages the key on `monbro-api-dev`) and `supabase-probe`. The other reading keeps section 11: the founder sets it on Fly, and the probe's Storage checks run inside the API's Machine. Nothing is built on it before the founder's answer.
- **In three PRs, in this order** (section 2): 5s, the `storage` script and the probe's Storage checks in `tools/ops`; 5b, their jobs, under a freeze; then, once `ops storage` has run on `dev` (the buckets made, the key staged and deployed), slice 5's routes and worker. 5s writes the probe's Storage checks without wiring them: wired before 5b gives the probe's jobs the key and `ops storage` makes the buckets, they would turn `deploy-dev` red; slice 5 wires them. In place of the probe user its header named (a Supabase Auth user made through Auth's admin API), 5s checks that Supabase Auth takes no sign-up (its public settings, which the probe already reads): `authenticated` holds no grant and no policy, and with sign-ups off no outsider holds it at all (`docs/plans/stage-1-storage.md`).
- **Routes:** `createUpload` (a signed upload URL for one pending object, for the caller and a merchant whose owner or manager they are, the object put with `PRIVATE_CACHE_CONTROL` from `services/api/src/storage/buckets.ts`: ADR-010, T14, T15), `getUpload`; `submitVerification` (Espace Pro); `listStudioVerifications` and `getStudioVerification` (admin and support), `createDocumentReadUrl` and `decideVerification` (admin).
- **Migrations 0007 (5u) and 0008 (5v):** uploads and their states (pending, processing, ready, rejected), the worker's jobs; then verification's submissions, decisions (actor, reason, scope, timestamps, evidence pointers: spec §19) and permitted activities. Campaign eligibility is a separate record, never implied by approval (spec §18).
- **The worker** (`services/api/src/worker.ts`; `docs/TECH-DESIGN.md` sections 2 and 6): the image's second Fly process group, `worker`, on `monbro-api-dev`. Its first job checks an upload's type and size, strips its metadata and location (T14), and makes the derivatives. A job is idempotent and never holds a database lock across a call to Storage (T24).
- **Storage on `dev`:** two buckets, a private one and a public one for derivatives only, made by the `ops` script `storage` (slices 5s and 5b), never by hand. A branch or catalog photo's public derivative is made only once its merchant is approved; until then it stays private, so a refused shop's façade photo, which is also verification evidence, is never public (the contract's `UploadPurpose` says such a photo shows on no public page before approval; this goes further, and slice 5 checks it against ADR-010).
- **The probe** gains: no bucket is public but the derivatives' one; the publishable key lists no bucket and reads no private object, with and without a URL (T15).
- **The rules, tested first:** an upload is the caller's and that merchant's only (another merchant's answers NOT_FOUND, T7); a replay with the same key signs a fresh URL for the same pending object (T54); a wrong type or size is refused and never readable; an image's EXIF and GPS are gone before anyone else can read it; a submission with something missing answers VERIFICATION_INCOMPLETE with each item, one that needs information is resubmitted, a decided one answers STATE_CONFLICT; a decision names its permitted activities, and a restriction the capability it restricts; a document is read only through a short-lived URL issued after the check, for that operator and that document (T14); support sees the verification masked (T13); no URL, key or object path reaches a log (the scanner).
- **Done when**, besides the routes on `dev`: an upload's whole path on `dev` (signed, put, checked, stripped, read through a short-lived URL), and ADR-010's check that a private URL stops working at its expiry despite Supabase's CDN, with the fallback through the API if it doesn't.
- **Privacy matrix:** the owner, a manager, another merchant's owner, a buyer, a guest, each Studio role (support masked).

## 7. Slice 6, the catalog and the stock ledger (`api/st1-catalog-stock`)

- **Update 2026-12-10:** slice 6 is two PRs: `api/st1-catalog` (migration 0010; the catalog, proposals and S02; `docs/plans/stage-1-catalog.md`), then `api/st1-stock` (migration 0011; the ledger and merges). Slice 7's migration becomes 0012.

- **Routes:**
    - public: `searchVariants`, `getVariant`;
    - Espace Pro: `proposeVariant`, `listCatalogProposals`, `listBranchStock`, `recordStockMovement`, `listStockMovements`;
    - Studio (admin): `listStudioCatalogProposals`, `getStudioCatalogProposal`, `decideCatalogProposal`, `previewVariantMerge`, `mergeVariants`.
- **Migration 0009** (0008 until slice 5's split): `product`, `variant` (brand or grade, pack count, net amount, unit; the saleable unit), `category_schema`, `alias`, the unique verified equivalence key, catalog proposals; `branch_stock` (on-hand, free, reserved; pools come with Plans d'offre in Stage 6), `stock_move` (delta, reason, idempotency key). Constraints refuse negative free or on-hand stock (T22).
- **The rules, tested first:**
    - receiving or counting appends a reasoned movement and raises free and on-hand together; a shelf sale lowers both (spec §9); a discrepancy is recorded as its own movement, never a silent correction; a count against a moved line answers VERSION_CONFLICT;
    - only an owner or a manager of that branch moves stock (slice 4's capabilities, T20);
    - a retried command with the same key and body returns the first answer; with a changed body, 409 (T54);
    - concurrent movements on one line serialize under the line's lock, in T24's order, and the last unit goes once (a race test with real concurrent connections);
    - a merge previews its branches, lines and units; with units reserved or pooled, UNITS_COMMITTED; applied, the duplicate points at the target, at each branch a `merge_out` and a `merge_in` move its units through the ledger, and no history or agreement changes (spec §19, §26; T59);
    - a proposal is accepted as a new variant, matched to an existing one, or rejected with a reason (FQ33's default); a decided proposal answers STATE_CONFLICT.
- **`dev`:** `db/seed/` gains the specs' fixtures' categories, products and variants (rice, televisions), synthetic and labelled (T60).
- **Privacy matrix:** the branch's manager, cashier and sales clerk, another branch's cashier, a competing branch, another merchant, a buyer, a guest, each Studio role.
- **Reviews:** money and concurrency (the ledger), besides the two every slice has.

## 8. Slice 7, invitations, revocation and feature switches (`api/st1-staff-switches`)

- **Update 2026-12-10:** slice 7 is two PRs, as slice 6 was: `api/st1-staff` (migration 0012: invitations, acceptance, revocation, `listStaffGrants`, and `capabilities` on `StaffInvitation`, which the app lane asked for; `docs/plans/stage-1-staff.md`), which the app lane's M21 waits for, then `api/st1-switches` (migration 0013: the feature switches, `listStudioMerchants`, `listStudioStaff`; S14), which the web lane's S14 waits for. `staff.suspended_branch` leaves `PENDING` with the second.
- **Routes:**
    - Espace Pro: `listStaffGrants`, `inviteStaff`, `acceptStaffGrant`, `revokeStaffGrant`;
    - Studio: `listFeatureSwitches`, `previewFeatureSwitch`, `applyFeatureSwitch`, `listFeatureSwitchChanges`, `listStudioStaff`, `listStudioMerchants`.
- **Migration 0010** (0009 until slice 5's split): invitations; `feature_switch` by locality, zone, merchant and branch, with its change history.
- **The rules, tested first:**
    - an invitation names a phone number and a role at branches, and says nothing about whether the number has an account (T21); only that number's account accepts it; no SMS goes to anyone (FQ11's provider isn't chosen; the invitee sees the invitation in `getMyPro` after signing in), and on `dev` invitations go only to the founder's test numbers (T60); a revoked grant ends at once and is archived for audit (spec §26);
    - a feature is available at a branch only when its locality's switch is on and no switch on its zone, merchant or branch is off; every route that offers a switchable feature asks `decide`, never its handler (T6);
    - a suspended branch, in Stage 1, is one with every feature switched off at its scope from S14: no new activity, existing access kept. Enforcement records after approval come in Stage 8;
    - paid joins stay off outside `dev` until the partner's evidence is in: PAID_JOINS_LOCKED at preview and apply (T44). The seeds leave them off on `dev` too; turning them on there is the founder's call;
    - A14 in part: a zone deactivated or a branch suspended stops new activity, keeps existing access, and gives buyers a way forward (the transactions come in Stage 2).
- **Privacy matrix:** `staff.revoked` and `staff.suspended_branch` leave `PENDING`; every role at its own branch, at another branch, at another merchant; a buyer; a guest; each Studio role.

## 9. Risks

| # | Risk | What it would cost | What this plan does |
|---|---|---|---|
| R1 | **Storage and the probe.** Two buckets arrive on `dev`, one public for derivatives, and a public bucket's objects are served past row-level security | The probe fails after slice 5's deploy, or a private file becomes public | The probe's new check names the one public bucket and refuses any other; a test puts a private object and asks for it with the publishable key, with and without a URL; the derivatives' bucket receives only the worker's output, and only after approval |
| R2 | **The worker in the image.** The API's image check refuses another command (`services/api/scripts/image.ts`), and the deploy checks every Machine's digest and health (`tools/ops/src/deploy.ts`) | The worker can't deploy, or `deploy-dev` fails on its Machine | Slice 5 changes `infra/api/fly.toml` (process groups `app` and `worker`), the image's allowed commands and the deploy's Machine checks together, with their tests; the worker has no HTTP service, so its health is its process |
| R3 | **Where the Supabase secret key lives** (`docs/TECH-DESIGN.md` section 11) | A secret in the wrong place, or a probe that can't check Storage | ADR 5a before slice 5, and the founder's answer before anything is built on it |
| R4 | **A contract change breaks Studio's smoke tests**, which the api lane can't edit (PR #9's lesson) | `ci` red on `main` for the web lane | Slice 2 keeps the fixtures and codes they use, runs `web-smoke` before pushing, and tells the web lane before it removes a code |
| R5 | **Concurrency in the ledger.** Stock races, merges during movements | A unit counted twice, or a negative line | T24's lock order written once in the ledger module; race tests with real connections against Postgres 17.11; a money and concurrency review |
| R6 | **Leaks through new audiences** (merchant staff by role, a competitor, Studio by role) | A buyer's phone or a document path reaches a shop or a log | A whitelist per audience, the scanner with planted sentinels on every new route (T9, T58); a privacy-and-security review on every slice |
| R7 | **Migrations on `dev`** run on every merge (`deploy-dev`'s `migrate`) | A broken migration stops `dev` | Each migration expands only (T59) and runs in `ci` from 0001 on a fresh database; before merge, also on a synthetic database at `main`'s last migration, never a copy of `dev`'s data |
| R8 | **`ops` on `dev` while another thread uses it** | A seed or a bucket script under another lane's check | The api thread claims `dev` through the coordinator before each `ops` run and releases it after (`docs/MILESTONES.md`, "Lanes") |
| R9 | **A message to a real person.** Staff invitations name phone numbers | An SMS or a notification to someone outside the project | No SMS or push is sent in Stage 1; on `dev`, invitations only to the founder's test numbers (T60; `CLAUDE.md`, "Git") |
| R10 | **A product question inside a slice** (FQ33, FQ34) | A slice stops | `docs/QUESTIONS.md` first; otherwise a new FQ with a default, reserved through the coordinator, and the safest reversible reading built |
| R11 | **Seeds that look real** | Synthetic data mistaken for a shop or a price | Seeds come from the specs' fixtures only, labelled in their names; never a real merchant (T60); paid joins stay off |

## 10. What's needed from the founder

1. **Done: ADR-038 approved (PR #56, 2026-12-09), and the founder added `SUPABASE_SECRET_KEY` to GitHub's environment `dev` (22:26 UTC),** from these steps: in `monbro-dev`, Settings → API Keys → a new secret key named "Mon Bro dev"; in GitHub, Settings → Environments → `dev` → Add environment secret, `SUPABASE_SECRET_KEY`. `ops storage`'s first run checks it. Next, **before slice 5 merges: Supabase Auth's sign-ups off** (in `monbro-dev`'s Authentication settings, "Allow new users to sign up" off), which the probe checks from slice 5 (`docs/plans/stage-1-storage.md`); the exact steps in slice 5's PR.
2. **FQ33** (asking a shop for more information about a proposed product, F50), before slice 6 merges; its default stands until then.
3. **Studio on `dev`:** opening Ouagadougou from S01 once slice 3 is deployed, and trying each Studio queue as its slice lands, with the steps in each PR.
4. **M02 on `dev`:** a blank test picture as the document, never a real identity document (the app lane's plan, section 5).
5. Nothing else in GitHub, Fly, Expo or Apple for the api lane's Stage 1.

## 11. Design handoff

None from this lane. Handoff 2 is the app lane's (`docs/design/handoff-2/brief.md` on `main`, PR #36), for all three lanes; it includes 22 of Studio's Stage 1 states from the web lane's list.
