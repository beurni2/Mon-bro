# Stage 1, api lane, slice 4: merchants, branches, staff roles and capabilities

Branch `api/st1-merchants`, from `main` at `64d4b77` (fast-forwarded to `aed7e74`, web's PR #44). Lane: api. `docs/plans/stage-1-api.md` section 5; the index `docs/plans/stage-1.md`.

## Goal

Espace Pro's first routes (spec §18, §26, §32; M01, M02, M03, M20): a person registers a merchant and its first branch, becomes its owner, reads and changes them, adds branches, and previews a branch's public storefront. Every merchant action is decided by `decide` from the caller's grants as the database holds them, at the branch it names (T20). The privacy matrix's shop roles leave `PENDING`.

Invitations, acceptance and revocation are slice 7's routes (`listStaffGrants`, `inviteStaff`, `acceptStaffGrant`, `revokeStaffGrant`). Uploads, photos and verification's submission are slice 5's. So here a branch has no photos, and any photo id answers NOT_FOUND naming `photo_upload_ids`.

## Roles and capabilities (T20)

Spec §18's five roles. The owner's grant covers every branch of its merchant and names none; every other grant is one role at one branch. A capability is resolved per branch from the roles held there (`services/api/src/authz/capabilities.ts`):

| Role | Capabilities at its branch |
|---|---|
| owner | all eight |
| manager | `answer_requests`, `confirm_prices`, `publish_offers`, `adjust_stock`, `manage_branches` (FQ35's default) |
| sales clerk | `answer_requests`, `confirm_prices` |
| cashier | `confirm_pickups` |
| finance | `view_settlements` |

**FQ35** (manager): spec §18 says only that "managers can adjust inventory or publish offers within scope". The default above gives a manager the sales clerk's tasks, the stock and offers, and their branch's details, which the contract's `updateBranch` already allows. It leaves out the cashier's pickups, finance's settlements and the owner's staff.

`decide` keeps its merchant rules (`merchant.read`, `merchant.manage`, `branch.read`, `branch.manage`) and gains `branch.capability`, for the slices whose commands need one (slice 6's stock). A merchant or branch the caller holds no active grant at answers NOT_FOUND; one they work at, for an action their role doesn't allow, FORBIDDEN (the contract, T7).

The session check reads a person's active grants at each request (`services/api/src/auth/sessions.ts` `authenticate`), and every command reads them again after its locks, in its own transaction (`grantsOf`), so a grant that ends mid-request grants nothing to the write.

## Migration 0006 (`0006_merchants.sql`)

- `merchant`: id, business name, the business number in E.164 (restricted: answers carry its last two digits, T13), version, instants.
- `merchant_category`: the categories it sells.
- `branch`: id, merchant, `public_id` (unique, opaque, its storefront's id from Stage 2; T16), name, zone and locality (one composite foreign key, so the zone is the locality's, T17), address, landmark, hours (a JSON list checked by the API against the contract), version, instants. Branches are indexed by zone.
- `staff_grant`: id, merchant, branch (null only for the owner's), user, role, `starts_at`, `ends_at`, `revoked_at`, instants. A check keeps the owner's grant branch-less and every other role's on a branch of its own merchant (a composite foreign key). Kept for audit (spec §26): no delete or truncate, and a trigger (`app.keep_grant`) keeps its merchant, branch, person, role and creation fixed and a revocation once made; only its end and a first revocation can change. One owner's grant per merchant.
- `verification`: one per merchant, `draft` at registration, with spec §18's six states, permitted activities, requested items, reason, `submitted_at`, `decided_at`, version.
- Row-level security on each, no policy (T15). Campaign eligibility has no row yet: it answers `not_started` with its three conditions missing until paid campaigns (T44).

## Routes

- `getMyPro`: the merchants where the caller holds an active grant, each branch they work at with their roles and capabilities there, and no invitations yet (slice 7).
- `createMerchant` (`Idempotency-Key`): the zone open (active, in an active locality), else ZONE_NOT_ACTIVE; each category offered now, else NOT_FOUND naming `category_ids`; the merchant, its first branch, the owner's grant and a draft verification in one command. 201 `Merchant`. (Studio's audit trail is for operators' decisions with their reasons; a shop's own records are their history, and grants are kept for audit, spec §26.)
- `getMerchant`, `updateMerchant` (`If-Match`): the owner's (`merchant.read`, `merchant.manage`). Other staff FORBIDDEN, anyone else NOT_FOUND.
- `createBranch` (`Idempotency-Key`): the owner's; the zone open, else ZONE_NOT_ACTIVE.
- `getBranch`: the owner and that branch's own staff (`branch.read`); another branch's staff NOT_FOUND.
- `updateBranch` (`If-Match`): the owner or a manager there (`branch.manage`).
- `getStorefrontPreview`: the owner or a manager there; `PublicStorefront` only. `published` is false until the verification is approved. `standing` is `closed` when the branch's zone or locality is closed, `restricted` when the verification is, otherwise `verified`, as it will read once approved.
- **Text that will be published refuses a phone number** (T13): the business name, a branch's name, address and landmark. After NFKC, separators (spaces, dots, dashes, slashes, underscores, brackets) are dropped; then a run of eight digits or more is a number (`packages/domain/src/text/phone.ts` `holdsPhoneNumber`). Answered INVALID_REQUEST naming the field, before anything is written.
- Hours: each period closes after it opens, at most two a day, no overlap; else INVALID_REQUEST naming `hours`. Stored sorted by day, then opening.
- **Order of checks (T7).** Each command takes its locks (account, merchant, branch, then geography), reads the caller's grants and asks `decide` first. Only then does it judge the body: phone numbers, hours, `If-Match`, the version, photos, the zone and categories. So a guessed id answers NOT_FOUND whatever the body holds, and a missing `Idempotency-Key` on `createBranch` is judged after the policy too. `createBranch` locks no merchant row (a branch adds a row; the merchant's own fields don't change). A nested field's `param` is its dotted path: `first_branch.zone_id`, `first_branch.name`.
- **A key reused under another body asks the policy first** (`services/api/src/command.ts` `runCommand`): a stored answer under the same key, replayed or refused as IDEMPOTENCY_MISMATCH, is answered only after `Receipt.mayReplay` passes, so a person who lost their grant, or a guess at another merchant's id with a seen key, answers NOT_FOUND, never 409.
- **Studio's counts now include branches** (slice 3's routes): `previewGeographyChange`'s impact counts the branches in the zone or locality and lists the first ten as `affected_branches` (by name); `listStudioLocalities` carries `branch_count`; the overview's `active_branches` counts branches in an open zone of an open locality.

## Tests first

- `packages/domain/src/text/phone.test.ts`: numbers written in every common way are found (`70 12 34 56`, `+226 70.12.34.56`, `0022670123456`, `(70)123456`); ordinary addresses and names aren't (`Secteur 15, rue 12.34`, `Avenue Kwame Nkrumah`, `Maison Awa 2000`).
- `services/api/src/authz/capabilities.test.ts` and `decide.test.ts`: each role's capabilities; an owner at every branch; others only at theirs; a grant before its start, after its end or revoked grants nothing (T20).
- `tests/src/db/merchants.test.ts`: 0006's constraints (the owner's grant branch-less, others on their merchant's branch, a branch's zone in its locality, one owner per merchant, no delete of a grant, public ids unique).
- `tests/src/pro/merchants.test.ts`: registration (the owner's grant, the draft verification; a replay byte for byte; a changed body IDEMPOTENCY_MISMATCH; ZONE_NOT_ACTIVE; a closed category NOT_FOUND); a planted number in each published field refused, and found in no answer, preview or log; reads and changes as each role; `If-Match`; a branch added and changed.
- `tests/src/pro/storefront.test.ts`: the preview's fields are exactly `PublicStorefront`'s; `published` and `standing` in each state; a closed zone shows `closed`.
- **Privacy matrix:** `staff.owner`, `staff.manager`, `staff.finance`, `seller.eligible_branch`, `seller.competing_branch`, `cashier.branch` and `cashier.other_branch` leave `PENDING`, with grants the world plants: a merchant with two branches (the manager, finance, a sales clerk and a cashier at the first; a cashier at the second) and a competitor with one (its sales clerk). Every row gains their cells; the new rows cover each route as every role. The business number and each staff member's name and number are planted (visible to no answer but its last two digits). `staff.revoked` and `staff.suspended_branch` stay pending for slice 7. Sentinel names carry letters only, so no planted name reads as a phone number. The harness matches a step's path to its route by template (`tests/src/privacy/operations.ts` `pathMatches`), and the matrix test has its own ten-minute limit (about 33 s locally).

## Build notes

- The API now imports `@monbro/domain` (the phone rule): `infra/api/Dockerfile` copies `packages/domain`'s manifest and source, and its `.dockerignore` lets them in (`services/api/src/image.test.ts` checks the instructions).
- Fastify's route printout nests `/v1/merchants` under `/v1/me` as `rchants`: the route regexes in `services/api/src/app.test.ts` and the privacy harness take the whole token.
- Follow-up, no source asks for it yet: a limit on how many merchants one person registers.

## For the other lanes

- app (slice 5, M01 and M03; slice 7, M20 and M21): the routes are live on `dev` after the merge; capabilities by role as above (FQ35); a published field holding a phone number answers INVALID_REQUEST naming it, a nested one by its dotted path (`first_branch.name`); photos arrive with slice 5.
- web (S01): geography's preview now counts branches and lists up to ten as `affected_branches`; localities carry `branch_count`; the overview's `active_branches` is real. S03 waits for slice 5's verification routes.
