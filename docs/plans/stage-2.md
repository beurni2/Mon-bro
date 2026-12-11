# Stage 2 plan: catalog v2 and strict eligibility, then Trouve-moi ça, reservation and pickup → Gate A

Written on 10 December 2026 by the api thread, which keeps this index, as it kept `stage-1.md`, and merged with PR #80. **Revised on 11 December 2026** for the founder's two specifications of 10 December 2026, brought in by the rulebook PR #84 (`c6725a9`; `docs/plans/ai-catalog-r1.md` sections 6 and 9). The scope is `docs/MILESTONES.md`, Stage 2, with its catalog part; the spec's milestone 1 exit: "One buyer finds an item, reserves the last unit, collects it and sees a verified receipt." Each lane's slices, risks and needs are in its own plan; this index holds what crosses lanes: the order, the freezes, Gate A's evidence, the founder's list and handoff 3. Stage 2A follows Gate A, with its own plan and index (section 7).

**Plan only, until the founder says to start Stage 2** (the coordinator's note, 2026-12-10). Stage 1 is part of Gate A, so no gate stands between the two stages; the start is the founder's word. Each lane revises its Stage 2 plan for the December 10 specifications first (`docs/plans/ai-catalog-r1.md` section 9, step 3), and nothing that depends on requests, dispatch, offers, search, M07 or handoff 3's changed frames merges before its lane's revision.

**Who edits this file:** the api thread. Each lane edits only its own plan; a change here goes through the coordinator.

## 1. The three plans

| Lane | Plan | State | Scope |
|---|---|---|---|
| api | `docs/plans/stage-2-api.md` | Merged with PR #80; revised on `api/st2-plan-ai` | The contract; catalog v2's identity, Studio's catalog and search; catalog photographs; Mes produits and the eligibility predicate (T65); submissions v2 and buyers' suggestions; requests by catalog identity, revisions and dispatch by the predicate; offers from registrations, threads and matches; reservations and the pickup credential; redemption, receipts, reviews and Espace Pro's counts; the storefront; support cases, Studio's S04 and S05, and A14's rest |
| app | `docs/plans/stage-2-app.md` | Merged with PR #81; the app lane revises it (`docs/plans/ai-catalog-r1.md` section 6.2) | Espace Pro's Mes produits (M07: shop types, the catalog's browse and search, variant and condition, the review, the list, submissions); B05 to B07, catalog first (the identity with its official photograph, the category's attributes, the honest count); Recherches (B08); comparison and thread (B09); reservations, pickup, receipt and review (B22 to B24); support (B30); storefront (B31); Espace Pro's dashboard (M04), Demandes (M05) and private offer (M06) with the matched registered product, reservations (M12), fulfilment board (M16), handover (M17); handoff 3 |
| web | `docs/plans/stage-2-web.md` | Not on `main` yet; the web lane writes it (`docs/plans/ai-catalog-r1.md` section 6.3) | Studio's catalog (S02: the editor, the photo library with rights, the proposals queue with "needs information" and consent, the mobile card preview); buyer support (S04) and request moderation (S05); the public storefront (W03) |

## 2. The order across lanes

The app and web lanes build on the contract's mock first, from the api lane's slice 2, so nothing waits for a route to start. A flow moves to `dev`, and the founder tries it there, once the api slice that serves it has merged and deployed; the api lane tells the coordinator each time. The catalog comes first (cat §14.3, phases A to C before any demand): nothing reaches a shop before the predicate decides who sees it. The app lane sets its own order within this one.

| api slice (in order) | On `dev` it serves | App screens that move to `dev` | Web screens that move to `dev` |
|---|---|---|---|
| 2. The contract | (the mock) every Stage 2 operation | All, on the mock | All, on the mock |
| 2b. The catalog's identity | Studio's catalog editor; the catalog's reads and search; `dev`'s synthetic catalog with the labelled placeholder | | S02's catalog editor (categories and schemas, shop types, entries, versions, aliases, archive, the card preview) |
| 2p. Catalog photographs | Studio's uploads, approval with rights, derivatives, revocation | Official photographs wherever the catalog shows | S02's photo library |
| 2c. Mes produits and the predicate | Registrations; the catalog's counts for a buyer; `dev`'s Stage 2 shops and their registrations | M07 (Mes produits); B05's catalog search | |
| 2d. Submissions and suggestions | Submissions v2 with consent, buyers' suggestions | M07's submissions; B06's suggestion when nothing matches | S02's proposals queue with "needs information" and consent |
| 3. Requests and dispatch | Requests by catalog identity, the honest count, revisions, zone expansion, renewal; Demandes through the predicate; buyer uploads | B05, B06, B07, B08; M05 | |
| 4. Offers, threads, matches | Private offers from registrations and their versions; matches; threads | B09; M06 | |
| 5. Reservations | Reservations, the pickup code, releases | B22, B23 (before the counter), B04's pickup due; M12 | |
| 6. The handover | Redemption, receipts, reviews, M04's counts | B23, B24; M04, M16, M17 | |
| 7. The storefront | The branch photos' public derivatives; the storefront and its reviews | B31 | W03 |
| 8. Support and moderation | Support cases; Studio's account search, cases and moderation; A14 | B30 | S04, S05 |

## 3. Freezes

Each CI-configuration PR (T58) goes up under a freeze the coordinator declares (`docs/MILESTONES.md`, "Lanes"):
- `api/st1-ci-checks`, Stage 1's owed checks: merged (PR #82, `dbe3516`);
- the cross-lane thread's audit keys (`tools/ci/journal_check.py`'s `ROW_KEY` gains `AI-01` to `AI-08`, `CAT-01` to `CAT-11`, `ai §N` and `cat §N`: `docs/plans/ai-catalog-r1.md` section 5.9), declared on 11 December 2026; until it merges, new audit rows put the key alone in their first cell;
- the privacy run's sharding, only if `ci` passes about 12 minutes as the matrix grows (`stage-2-api.md`, R8).

The app and web lanes name theirs in their plans.

## 4. Gate A's evidence

Gate A: a shop answers, and a buyer collects (`docs/MILESTONES.md`). The founder checks, in Expo Go, on Espace Pro and in Studio, with the routes on `dev`:

| Check | Acceptance test | api slice | Screens |
|---|---|---|---|
| Ben's television request with a private 150 000 F budget, and the shops' view without it | A03; UX02 | 3, 4 | B05, B06, B07, M05 |
| A shop registered for electronics only doesn't see Ben's television request, by list, detail or a guessed id | CAT-01, CAT-03 | 2c, 3 | M07, M05 |
| A branch that registered the 43″ Wi-Fi television in Ben's zone sees it, while a 32″, an unknown-Wi-Fi or a used-only registration doesn't | CAT-02, CAT-03 | 2c, 3 | M07, M05 |
| A pending submission grants nothing, and its approval with consent activates the registration once | CAT-04 | 2d | M07, S02 |
| Two shops' private offers, compared on equal terms | A03 | 4 | B09, M06 |
| The last unit reserved while a second attempt loses with a clear message | A08 | 5 | B22 |
| The counter handover with the buyer's code: a wrong branch or code refused, a repeat returning the same receipt | A10; UX09 | 6 | B23, M17 |
| The receipt | | 6 | B24 |

The report: the lanes that finish first write their parts and wait; the lane that finishes last puts them in one PDF on the `evidence` branch under `gates/`, posts it, and records the founder's answer in `docs/GATES.md` (`docs/MILESTONES.md`, "Joint gates"). The api lane's part:
- the privacy matrix's and the leak scanner's results on every Stage 2 route, with the matrix's new catalog roles denied, and the two allowed in part (`seller.stock_unknown`, `seller.offer_holder_lost_eligibility`) only as far as `docs/TECH-DESIGN.md` section 9 says (`stage-2-api.md` section 5; `seller.plan_participants_ineligible` waits for Stage 7);
- CAT-01 to CAT-04 on `dev`, and the tests of CAT-05 to CAT-07, CAT-10, CAT-11's deterministic part and ai §18.2's first (Trouve-moi ça's part), second, third and sixth items (`stage-2-api.md` section 12);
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
| 1 | With the plan PRs | **The three revised plans** for the December 10 specifications; FQ44 to FQ48 and the app lane's FQ49 and FQ50 keep their defaults until answered; **FQ69** (an offer whose branch lost eligibility before a revision) is open, and its default is built meanwhile | all |
| 2 | Before any Stage 2 build | **The word to start Stage 2,** knowing that A01 completes in Stage 3 with the reservable retail quote | all |
| 3 | When the app lane's revision merges | **Handoff 3,** revised or with its follow-up for Mes produits, the catalog-first composer and S02's states: pasted into Claude Design, the export attached in the app thread | app |
| 4 | Before slices 2b, 2p and 2c | **ADR-044, ADR-045 and ADR-046,** written proposed by the rulebook PR; with them, **ADR-041** (slice 2b: the search index's scope and the text folding) and slice 2c's **two ADRs** (a unit's condition in the ledger; the lock order's new rows) | api |
| 5 | With the api lane's slice 3 | **Five people on `dev`:** Ben, a second buyer, two shop owners and a cashier, as test numbers playing slice 2c's seeded shops, with the steps in that PR | api |
| 6 | As each flow reaches `dev` | **Try it,** with the steps in each PR | all |

Nothing else to add in GitHub, Fly, Expo or Apple for Stage 2 so far. Stage 2A's needs (a Cloudflare account with a token limited to Workers AI, and two hosts in the environment; FQ59 is answered, PR #86: Cloudflare Workers AI on `dev` with synthetic data only) come with its plan.

## 6. Design handoff 3

The app lane writes it for all three lanes (`docs/design/handoff-3/brief.md`), with the web lane's S02, S04, S05 and W03 states. The December 10 specifications change its B05, B06, B07, M05 and M06 frames and add Mes produits and S02's catalog states: if the brief wasn't sent yet, the app lane revises it in its plan revision; if it was, the app lane writes a short follow-up handoff for the changed and new states (`docs/plans/ai-catalog-r1.md` section 6.4). The export comes back attached in the app thread; the app lane's design PR brings it into `design/reference/`.

## 7. Stage 2A

AI guidance and cloud voice for Trouve-moi ça, after Gate A, with no gate of its own: Gate B's report carries its evaluation (ADR-050; `docs/MILESTONES.md`, Stage 2A). Its index, `docs/plans/stage-2a.md`, is written once Gate A's report is posted, by the api lane, which keeps it as it keeps this one; each lane writes its own plan, `docs/plans/stage-2a-<lane>.md`, so that no two lanes edit one file (ADR-037; `docs/plans/ai-catalog-r1.md` section 7).
