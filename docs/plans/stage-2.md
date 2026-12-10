# Stage 2 plan: Trouve-moi ça, reservation and pickup → Gate A

Written on 10 December 2026 by the api thread, which keeps this index, as it kept `stage-1.md`. The scope is `docs/MILESTONES.md`, Stage 2; the spec's milestone 1 exit: "One buyer finds an item, reserves the last unit, collects it and sees a verified receipt." Each lane's slices, risks and needs are in its own plan; this index holds what crosses lanes: the order, the freezes, Gate A's evidence, the founder's list and handoff 3.

**Plan only, until the founder says to start Stage 2** (the coordinator's note, 2026-12-10). Stage 1 is part of Gate A, so no gate stands between the two stages; the start is the founder's word.

**Who edits this file:** the api thread. Each lane edits only its own plan; a change here goes through the coordinator.

## 1. The three plans

| Lane | Plan | Its branch until merged | Scope |
|---|---|---|---|
| api | `docs/plans/stage-2-api.md` | `api/st2-plan` | The contract; requests, revisions and dispatch; offers, threads and matches; reservations and the pickup credential; redemption, receipts, reviews and Espace Pro's counts; global search and the public storefront; support cases, Studio's S04 and S05, and A14's rest |
| app | `docs/plans/stage-2-app.md` | `app/st2-plan` | Search (B05); the composer, zones and preview (B06, B07); Recherches (B08); comparison and thread (B09); reservations, pickup, receipt and review (B22 to B24); support (B30); storefront (B31); Espace Pro's dashboard (M04), Demandes (M05), private offer (M06), reservations (M12), fulfilment board (M16), handover (M17); handoff 3 |
| web | `docs/plans/stage-2-web.md` | The web lane's plan branch | Studio's buyer support (S04) and request moderation (S05); the public storefront (W03) |

## 2. The order across lanes

The app and web lanes build on the contract's mock first, from the api lane's slice 2, so nothing waits for a route to start. A flow moves to `dev`, and the founder tries it there, once the api slice that serves it has merged and deployed; the api lane tells the coordinator each time. The app lane keeps this order, with search after the handover (relayed 2026-12-10).

| api slice (in order) | On `dev` it serves | App screens that move to `dev` | Web screens that move to `dev` |
|---|---|---|---|
| 2. The contract | (the mock) every Stage 2 operation | All, on the mock | All, on the mock |
| 3. Requests and dispatch | Requests, revisions, zone expansion, renewal; Demandes; buyer uploads; `dev`'s Stage 2 people and shops | B06, B07, B08; M05 | |
| 4. Offers, threads, matches | Private offers and their versions; matches; threads | B09; M06 | |
| 5. Reservations | Reservations, the pickup code, releases | B22, B23 (before the counter), B04's pickup due; M12 | |
| 6. The handover | Redemption, receipts, reviews, M04's counts | B23, B24; M04, M16, M17 | |
| 7. Search and the storefront | Global search; the public storefront and its reviews | B05, B31 | W03 |
| 8. Support and moderation | Support cases; Studio's account search, cases and moderation; A14 | B30 | S04, S05 |

## 3. Freezes

Each CI-configuration PR (T58) goes up under a freeze the coordinator declares (`docs/MILESTONES.md`, "Lanes"). Stage 2 expects, from the api lane:
- `api/st1-ci-checks`: Stage 1's owed checks (duplicate ADR, FQ and limitation numbers; `.gitattributes` in the config guard; `ops_steps.py`'s variables), before the contract slice;
- the privacy run's sharding, only if `ci` passes about 12 minutes as the matrix grows (`stage-2-api.md`, R8).

The app and web lanes name theirs in their plans.

## 4. Gate A's evidence

Gate A: a shop answers, and a buyer collects (`docs/MILESTONES.md`). The founder checks, in Expo Go and on Espace Pro, with the routes on `dev`:

| Check | Acceptance test | api slice | Screens |
|---|---|---|---|
| Ben's television request with a private 150 000 F budget, and the shops' view without it | A03; UX02 | 3, 4 | B06, B07, M05 |
| Two shops' private offers, compared on equal terms | A03 | 4 | B09, M06 |
| The last unit reserved while a second attempt loses with a clear message | A08 | 5 | B22 |
| The counter handover with the buyer's code: a wrong branch or code refused, a repeat returning the same receipt | A10; UX09 | 6 | B23, M17 |
| The receipt | | 6 | B24 |

The report: the lanes that finish first write their parts and wait; the lane that finishes last puts them in one PDF on the `evidence` branch under `gates/`, posts it, and records the founder's answer in `docs/GATES.md` (`docs/MILESTONES.md`, "Joint gates"). The api lane's part:
- the privacy matrix's and the leak scanner's results on every Stage 2 route;
- the zone expansion reaching only newly eligible branches (A02);
- a revision suspending an old offer (A04), and the expired request's release and renewal (A05);
- a suspended branch and a deactivated zone (A14);
- A05's seven days shown by tests with fake clocks, not on `dev`, whose clock moves only with the founder's yes.

The app and web lanes' parts: their screenshots and Expo Go and Studio checks.

A01 completes in Stage 3, with the reservable retail quote: a departure from `docs/MILESTONES.md`, which lists A01 in Stage 2 (section 5, row 2). Stage 2 covers its API part (an account at reserving, branch and stock rechecked).

## 5. What's needed from the founder

In the order the work needs them. Each lane's PR gives the exact steps when its slice gets there.

| # | When | What | Lane |
|---|---|---|---|
| 1 | With the plan PRs | **The three plans**, **FQ44 to FQ48** (`docs/QUESTIONS.md`), whose defaults stand until answered, and **ADR-042** (T24's lock order gains the request, the offer, the reservation, the purchase and the pickup credential) | all |
| 2 | Before any Stage 2 build | **The word to start Stage 2**, knowing that A01 completes in Stage 3 with the reservable retail quote | all |
| 3 | When the app lane's plan merges | **Handoff 3:** paste `docs/design/handoff-3/brief.md` into Claude Design and attach the export in the app thread, as for handoff 2 | app |
| 4 | In the search slice's PR | **ADR-041:** requests stay out of the search index, and the API's own text folding instead of the `unaccent` extension (ADR-023) | api |
| 5 | With the api lane's slice 3 | **Five people on `dev`:** Ben, a second buyer, two shop owners and a cashier, through more test numbers or a seed of synthetic shops, with the steps in that PR | api |
| 6 | As each flow reaches `dev` | **Try it,** with the steps in each PR | all |

Nothing else to add in GitHub, Fly, Expo or Apple for Stage 2 so far.

## 6. Design handoff 3

The app lane writes it for all three lanes (`docs/design/handoff-3/brief.md`, on `app/st2-plan`), with the web lane's S04, S05 and W03 states. The export comes back attached in the app thread; the app lane's design PR brings it into `design/reference/`.
