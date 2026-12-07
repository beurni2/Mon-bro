# Stage 0, slice 4: the contract and its mock

Branch `api/st0-contract`, from `main` at `31c07eb`. Lane: shared (the api thread, as the one session).

## Goal

`packages/contracts/openapi.json`, the OpenAPI 3.1 contract for Stage 0's and Stage 1's endpoints, generated from TypeBox schemas and checked by `ci`'s `openapi` step; and a Prism mock that answers every operation with the specs' fixtures, so the web thread (which starts once this merges) and later the app thread build against it (`docs/MILESTONES.md`, Stage 0, "The contract", and "Lanes": "The contract is the seam").

Sources: spec §2, §9, §18, §19, §26, §28 and §32; ux §04 (onboarding), §16 (Espace Pro), §27 (Studio and public screens), B01 to B04, B29, M01 to M03, M07, M11, M20, M21, S01 to S03, S14; `docs/TECH-DESIGN.md` sections 6 and 7; ADR-005, ADR-008, ADR-010, ADR-012, ADR-028. Invariants: T1, T6, T7, T9, T12 to T15, T17, T19 to T23, T47, T54, T58, T60.

## Versions, read on 7 December 2026

- `typebox` 1.4.8 (npm). It's the line `@fastify/type-provider-typebox` 6.3.0 names as its peer (`typebox ^1.1.14`), so the API's Fastify routes (slice 5 onwards) use these schemas as they are. `@sinclair/typebox` 0.34 is the older line.
- `@stoplight/prism-cli` 5.16.0 (npm), as Tadayo's mock uses it. Its dependency `@scarf/scarf` has an install script that sends analytics: `pnpm-workspace.yaml` denies it (`allowBuilds`), as Tadayo's does.
- Fastify 5.12.8 (npm), for slice 5; nothing of Fastify is installed here.

## How it's built (ADR-031)

Adapted from Tadayo's `packages/contracts` (`beurni2/tadayo` at `9e4fda0`, ADR-018), with TypeBox in place of zod and JSON in place of YAML (ADR-005 names `openapi.json`).

- Each operation is declared as data in `packages/contracts/src/operations/`: its id, method, path, summary, description and sources, whether it's public, idempotent (an `Idempotency-Key`) or versioned (`If-Match`), its query, body and success schema, and the errors it adds to the ones every operation of its kind returns.
- Named schemas (`src/registry.ts`) become `components.schemas`; every other place refers to them. Tagged unions become `oneOf` with a discriminator.
- `src/document.ts` builds the document; `scripts/openapi.ts write` writes `openapi.json`, and `openapi:check` (the `ci` step `openapi`) fails when the file and the schemas differ.
- The API's Fastify routes register these operations, with the same TypeBox schemas, from slice 5; a test there will fail if a route and the contract disagree. So the schemas Fastify validates with are the ones that generate the contract (ADR-005), without a running server here.
- The errors' safe French messages (spec §28) live in `packages/contracts/strings/shared.errors.json`, in neither tu nor vous, so the copy lint reads them (ADR-028).

## The rules every operation keeps (from spec §28, `docs/TECH-DESIGN.md` section 6, the invariants)

- `/v1`; a bearer access token from `POST /v1/auth/verify` (ADR-008), except on public operations.
- An object the caller may not see answers exactly as a missing one: 404 `NOT_FOUND` (T7), whether it's named in the path or in the body. 401 asks for sign-in; 403 refuses an action on something the caller can see. Each Studio operation names the Studio roles that may call it (`x-studio-roles`; spec §32: least privilege); anyone else gets 403 before anything is looked up.
- Commands that create records or move stock take an `Idempotency-Key`, kept per caller; the same key with a changed body is 409 `IDEMPOTENCY_MISMATCH` (T54). A receipt never replays a signed URL: a replayed upload signs a fresh one, and a document's read URL, which nothing keeps, takes no key and answers 200. Editable objects carry a `version` and take `If-Match`; a stale one is 409 `VERSION_CONFLICT`.
- Errors: one body with a stable code, a safe French message, the request id, and the parameter or the facts that help (`current_version`, `attempts_left`, `retry_after_seconds`). 422 for invalid input, 429 with `Retry-After` for throttling.
- Times are UTC instants; time-sensitive answers carry `server_time` (T1). Lists are cursor-paged with an opaque cursor.
- Requests refuse unknown fields; answers may gain fields. Every answer says `Cache-Control: private, no-store`.
- Each answer is its audience's projection: the buyer's own, a branch's staff, a guest, Studio (T9). No answer carries a phone number but its last two digits (T13), nor a document's contents.

## The operations

Stage 0 (identity, ADR-008, spec §32, T21):
- `GET /v1/health`.
- `POST /v1/auth/code`, `POST /v1/auth/verify`, `POST /v1/auth/second-factor/enrollment`, `POST /v1/auth/second-factor/verify`, `POST /v1/auth/refresh`, `POST /v1/auth/sign-out`. The code's answer is the same whether or not an account exists. The verification names its client (`app` or `studio`): only a `studio` sign-in by Studio staff passes through the TOTP second factor, and only that session reaches `/v1/studio/`.
- `GET /v1/me`, `PATCH /v1/me`.
- `GET /v1/studio/overview` (S01's empty overview).

Stage 1 (spec §2, §9, §18, §19, §26), each in its first form, which the api lane's Stage 1 PRs refine:
- Geography: `GET /v1/localities`, `GET /v1/zones`, `PUT /v1/me/zones` (T17).
- Espace Pro: `GET /v1/me/pro` (memberships, branches, roles, effective capabilities, invitations); `POST /v1/merchants`, `GET` and `PATCH /v1/merchants/{merchant_id}`, `POST /v1/merchants/{merchant_id}/verification-submissions`; `POST /v1/merchants/{merchant_id}/branches`, `GET` and `PATCH /v1/branches/{branch_id}`; `GET` and `POST /v1/merchants/{merchant_id}/staff-grants`, `POST /v1/staff-grants/{grant_id}/acceptance`, `POST /v1/staff-grants/{grant_id}/revocation` (spec §18's roles, T20); `POST /v1/uploads` and `GET /v1/uploads/{upload_id}` (signed upload URLs, T14, T15).
- Catalog and stock: `GET /v1/categories`, `GET /v1/catalog/variants`, `GET /v1/catalog/variants/{variant_id}`, `POST /v1/catalog/proposals`, `GET /v1/merchants/{merchant_id}/catalog-proposals`; `GET /v1/branches/{branch_id}/stock`, `POST /v1/branches/{branch_id}/stock-movements`, `GET /v1/branches/{branch_id}/stock-movements` (T22, T23).
- Studio: `GET /v1/studio/localities`, `POST /v1/studio/geography-previews`, `POST /v1/studio/geography-changes`, `GET /v1/studio/geography-changes` (S01; S14's audit trail); `GET /v1/studio/catalog-proposals`, `POST /v1/studio/catalog-proposals/{proposal_id}/decisions`, `POST /v1/studio/variant-merge-previews`, `POST /v1/studio/variant-merges` (S02; ux §27: preview affected records before merging); `GET /v1/studio/verifications`, `GET /v1/studio/verifications/{verification_id}`, `POST /v1/studio/documents/{document_id}/read-urls`, `POST /v1/studio/verifications/{verification_id}/decisions` (S03); `GET /v1/studio/feature-switches`, `POST /v1/studio/feature-switch-previews`, `POST /v1/studio/feature-switch-changes`, `GET /v1/studio/feature-switch-changes`, `GET /v1/studio/staff` (S14).

Fifty-two operations in all. Studio's consequential changes (geography, merges, feature switches) are previewed first: the preview counts who is affected and returns a `preview_id` that belongs to the operator who made it, and the change applies that preview with the operator's reason, takes effect then, or answers `STATE_CONFLICT` when the facts moved since (ux §27). Each change names its operator, and its history is listed for S14's audit trail and rollback path.

Outside this slice: everything from Stage 2 on (requests, offers, quotes, plans, reservations, money), account deletion and recovery (Stage 8), public pages (Stage 7).

## Choices made in this first form

Each is reversible, and none is a product decision the sources leave open; the api lane's Stage 1 PRs refine them.
- **Signing in:** six-digit codes; the verification names its client, `app` or `studio`; the refresh token is bound to the installation's own id (ADR-008).
- **Roles and grants:** owner, manager, sales clerk, cashier and finance (spec §18). The owner's grant covers the whole merchant and has no branch; every other grant is one role at one branch, and an owner invites only to the roles below owner. The contract carries each grant's effective capabilities; which role has which is the authorization module's, from slice 6, not the contract's. The fixtures show the owner with all of them, a cashier with `confirm_pickups` and a sales clerk with `answer_requests` and `confirm_prices`.
- **Verification:** its states are spec §18's; it permits three activities (answering requests, confirming daily prices, offering Plans d’offre), and campaign eligibility is a separate record with spec §18's three conditions.
- **Branches** keep their zone in this first form: `PATCH /v1/branches/{branch_id}` changes the details but not the zone (spec §2: one active zone at a time, and moves keep transactions' snapshots).
- **Phones:** no answer carries a number but its last two digits, the merchant's own business number included (T13).
- **Feature switches** are set per locality, zone, merchant or branch (docs/MILESTONES.md, Stage 1; spec §19), for five features: requests, daily prices, buying plans, Plans d’offre and paid joins. A feature is on at a branch only when its locality's switch is on and no narrower switch is off. Paid joins' switch is necessary but not sufficient: the campaign's payment model and the network are checked against the partner's evidence too (T44). Switches by payment network, and changes scheduled for later, come with the partner and with Stage 4.
- **Studio roles** per operation (spec §32): admin for every change, the merge and the document read URL; support also reads the geography, its history and the verification queue; every role opens the overview. Granting a Studio role stays the `ops` staff-grant script's (slices 6 and 8b).
- **Stock** moves only through the ledger (T22): every movement carries all four deltas, the line's version after it and who recorded it, and a variant merge records a `merge_out` and `merge_in` pair at each branch. A count always carries the version it started from; a movement queued offline may. In Stage 1 nothing is reserved or pooled yet, so a movement that would take free stock below zero is refused; how a count or a discrepancy against promised units is recorded is settled with Stage 2's reservations. `pooled` is one number until Stage 4 breaks it down.
- **Verification documents** name their kind (identity or branch document) and, for a branch document, the branch. A merchant's first branch takes no photos: photos are uploaded once the merchant exists, since an upload belongs to a merchant.
- **Uploads:** JPEG and PNG photos and PDF documents, up to 10 MB, for three purposes: a verification document, a branch photo, a catalog photo.
- **Invalid input is 422** (spec §28), not Fastify's default 400: slice 5 maps Fastify's validation errors to `INVALID_REQUEST`.
- **The `dev` server** is listed at Fly's own hostname, `https://monbro-api-dev.fly.dev`, until a domain exists (FQ15).

## The fixtures (T60)

The specs' illustrative world on Wednesday 2 December 2026 in Africa/Ouagadougou (UTC+0): Ben (zones Gounghin, Pissy, Patte d'Oie) and Debby (Gounghin, Pissy); the locality Ouagadougou, with the zones Gounghin, Pissy, Patte d'Oie and Ouaga 2000, and Bobo-Dioulasso inactive (spec §34: considered after Ouagadougou); the six branches the specs name, and Boutique Awa · Pissy (the M17 render's branch) as Maison Awa's second, the fixtures' one merchant with two branches, for branch scope (T20); the specs' products (Riz parfumé · Marque du Marché · sac de 25 kg, Huile végétale · 5 L, Ventilateur sur pied, Smart TV 43 pouces, Kit solaire, Polo en coton · taille M). Phone numbers are synthetic (`+22600000001` onwards), addresses say they're fictional, tokens say they're the mock's, and no photograph appears. Merchant staff have no names in the fixtures, only their numbers' last two digits: the specs name no one but Ben and Debby.

## Tests first

`packages/contracts/src/contract.test.ts`:
- the document builds, is OpenAPI 3.1, and `openapi.json` is what the schemas write now;
- every operation id and method-and-path is unique, every path parameter is declared, every operation has a success example, and every error it can return has an example;
- every example validates against its schema, and no example holds a key the document doesn't name (`src/strict.ts`, from Tadayo's);
- request bodies refuse unknown fields; answers never reach a closed object; every editable object's update takes `If-Match`, and every command that creates a record or moves stock takes an `Idempotency-Key`;
- every Studio operation names its Studio roles, and only Studio's do; the roles are `StudioRole`'s;
- an invited person shows only their number's last two digits; a count needs the version it started from; a display name is one line;
- no response schema names a field outside the projection rules: no `phone` but `phone_suffix`, no budget, no document URL outside Studio's read-URL answer, no code or token outside the sign-in answers;
- every error message is in `strings/shared.errors.json`, and the copy lint passes on it.

`packages/contracts/src/mock.test.ts`: Prism serves `openapi.json`; each listed operation answers with its fixture, `Prefer: code=…` gives an error example, and a request with an unknown field or a bad phone number is refused.

## Done when

`pnpm -r run test`, `lint`, `typecheck`, `format:check` and `lint:copy` pass; `ci`'s `openapi` step runs `openapi:check` for real and is green; a fresh subagent's review is answered; the founder approves. Then the coordinator starts the web thread.
