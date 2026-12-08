# Stage 1 plan: geography, accounts, branches and catalog → part of Gate A

Written on 8 December 2026 by the api thread, which keeps this index, as it kept `stage-0.md` (agreed through the coordinator, 2026-12-08 20:08 UTC). The founder passed Gate 0 at 20:06 UTC and said to start Stage 1. The scope is `docs/MILESTONES.md`, Stage 1. Each lane's slices, risks and needs are in its own plan; this index holds what crosses lanes: the order, the freezes, what Stage 1 brings to Gate A, the founder's list and handoff 2.

**Who edits this file:** the api thread. Each lane edits only its own plan; a change here goes through the coordinator.

## 1. The three plans

| Lane | Plan | Its branch until merged | Slices |
|---|---|---|---|
| api | `docs/plans/stage-1-api.md` | `api/st1-plan` | The contract's gaps; geography and the buyer's profile, with the command path; merchants, branches, staff roles and capabilities; uploads, the worker and verification (after an ADR on the Storage key, with a freeze PR for `ops`); the catalog and the stock ledger; invitations, revocation and feature switches |
| app | `docs/plans/stage-1-app.md` | On `main` (PR #36, `91876cf`) | The data layer; B03 and the launch; Home's first form and Moi; Espace Pro's set-up (M01 to M03); catalog and stock (M07, M11); storefront and staff (M20, M21); handoff 2's design PR |
| web | `docs/plans/stage-1-web.md` | On `main` (PR #37, `544aed9`) | Studio's geography (S01), verification (S03), catalog (S02) and controls (S14), each on the mock first, then on `dev` |

## 2. The order across lanes

The app and web lanes build every screen on the contract's mock first, so nothing waits for a route to start. A flow moves to `dev`, and the founder tries it there, once the api slice that serves it has merged and deployed. The api lane tells the coordinator when each slice is on `dev`.

| api slice (in order) | On `dev` it serves | App slices that move to `dev` | Web slices that move to `dev` |
|---|---|---|---|
| 2. The contract's gaps | On `dev`, `environment` on Studio's overview and archived zones on `Me`; the mock gains `getStudioCatalogProposal`, the new error codes, switch scope names, the merchant picker and the storefront preview | (the mock and `dev`) B29's and B03's replacement zones; (the mock) M20's preview | (the mock) S02's deep links, S14's scope names; (`dev`) the overview's environment |
| 3. Geography, profile, command path | Localities, zones, categories, the buyer's profile and Mes zones; Studio's geography | Slice 3 (B03), slice 4 (Home, Moi) | S01 |
| 4. Merchants and branches | Merchants, branches, roles and capabilities; the storefront preview | Slice 5's M01 and M03 | |
| 5. Uploads and verification | Signed uploads, checked and stripped by the worker; verification; Studio's S03 | Slice 5's M02; slice 7's photos | S03 |
| 6. Catalog and stock | Variants, proposals, the stock ledger; Studio's S02 | Slice 6 (M07, M11) | S02 |
| 7. Invitations and switches | Staff invitations and revocation; feature switches; Studio's staff and merchants | Slice 7 (M20, M21) | S14 |

The web lane first asked for S02 before S03; its plan on `main` now follows this order. S03's routes come first because a catalog proposal and a stock line belong to a merchant's branch, and an upload to a merchant: merchants (slice 4) come before uploads and verification (slice 5), and both before the catalog (slice 6). S02 stays on the mock until slice 6.

## 3. Freezes

Each CI-configuration PR (T58) goes up under a freeze the coordinator declares: every lane confirms it has no branch about to merge, and none starts one until it merges (`docs/MILESTONES.md`, "Lanes"). Stage 1 expects:
- **app:** the `app` workflow's displays split across jobs before the Lab passes about 130 of its 150 states (`stage-1-app.md`, section 2), around the app lane's slice 6;
- **api:** `api/st1-uploads-ops`: `ops.yml`'s Storage script, the probe's key, `deploy-dev.yml`'s probe job and `tools/ci/ops_steps.py`, in one PR, after the founder's answer to the Storage key's ADR (`stage-1-api.md`, sections 2 and 6).

## 4. What Stage 1 brings to Gate A

Gate A comes after Stage 2 (`docs/MILESTONES.md`): a shop answers, and a buyer collects. Stage 1 lays what its checks stand on:
- Ben's zones and Mes zones (spec §2; T17), for the request's coverage and A02's expansion;
- verified merchants with branches, each in one active zone, for the shops that answer;
- staff roles and capabilities resolved per branch (T20), for the cashier at the counter (A10);
- the command path (T54): idempotency receipts, version checks, audit and outbox events, for every Stage 2 write;
- exact variants and the stock ledger with its lock order (T22 to T24), for the last unit's race (A08);
- feature switches and A14 in part: a zone deactivated or a branch suspended stops new activity and keeps existing access;
- the privacy matrix and the leak scanner on every Stage 1 route, for Gate A's report.

## 5. What's needed from the founder

In the order the slices need them. Each lane's PR gives the exact steps when its slice gets there.

| # | When | What | Lane |
|---|---|---|---|
| 1 | When the app lane's plan merges | **Handoff 2:** paste `docs/design/handoff-2/brief.md` into Claude Design, in the project that made handoffs 0 and 1, and attach the export in the app thread. Nothing waits for it | app |
| 2 | Before the api lane's slice 5 (uploads) | **The Storage key's ADR**, then **a Supabase secret key for `dev`'s Storage**, put where the ADR's answer says (proposed: the GitHub environment `dev`, as `SUPABASE_SECRET_KEY`), with the steps in the slice's PR; nobody pastes it in a chat | api |
| 3 | Before the app lane's slice 5 merges | **FQ34:** the words for the statuses and labels the specs and handoff 1 don't name, shared by Espace Pro and Studio. Its defaults were agreed by the app and web lanes | app, web |
| 4 | Before the api lane's slice 6 merges | **FQ33:** can Studio ask a shop for more information about a proposed product (F50)? Default: no; a rejection's reason says what's missing, and the shop sees the proposal as refused | api, web |
| 5 | Before the app lane's slice 6 merges | **FQ30:** the French label for the Plan d'offre pool in M11. Default: "Alloué au Plan d'offre" | app |
| 6 | As each flow reaches `dev` | **Try it:** opening Ouagadougou from Studio's S01; then each Expo Go and Studio check in its PR, with the steps there. For M02's document, a blank test picture, never a real identity document | all |

Nothing else to add in GitHub, Fly, Expo or Apple for Stage 1.

## 6. Design handoff 2

The app lane writes it for all three lanes: `docs/design/handoff-2/brief.md` on `main` (PR #36), one block to paste. It asks for 54 frames and three questions: the states Stage 0 built from components, the Stage 1 app states handoff 1 didn't draw, the web lane's Stage 0 sign-in and overview frames, and 22 of Studio's Stage 1 states that handoff 1 didn't draw, from the web lane's list, whose names the app and web lanes agreed (2026-12-08). The export comes back attached in the app thread; the app lane's design PR brings it into `design/reference/`, and the web lane builds its Studio states from those frames.
