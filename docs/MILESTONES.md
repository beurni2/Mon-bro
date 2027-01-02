# Mon Bro stages and gates

Version 1.0 · 5 December 2026

The build spec plans seven milestones, 0 to 6 (spec §34). This build covers them up to the controlled pilot (milestone 5), in nine stages, Stage 0 to Stage 8 (ADR-019), and Stage 2A, added for the founder's catalog and AI specifications of 10 December 2026 (ADR-050):

| Stage | What it builds | The spec's milestone | Gate |
|---|---|---|---|
| Stage 0 | Foundations and spikes | (milestone 0's operating setup is the founder's field work, alongside) | Gate 0 |
| Stage 1 | Geography, accounts, branches and catalog | 1, Marketplace foundation | part of Gate A |
| Stage 2 | Catalog v2, Mes produits and strict eligibility; Trouve-moi ça, reservation and pickup | 1, its exit | Gate A |
| Stage 2A | AI guidance and cloud voice for Trouve-moi ça (ADR-050) | (the AI spec's build order, ai §19.1) | none of its own; Gate B's report carries its evaluation |
| Stage 3 | Le Prix du Jour, alerts and favourites | 2, Local price utility | part of Gate B |
| Stage 4 | Money infrastructure, with the simulated partner | 3, Financial infrastructure | Gate B |
| Stage 5 | Store apps, push and links | (the store switch: ADR-007) | part of Gate C |
| Stage 6 | Plans d'offre | 4, Les bons plans | part of Gate C |
| Stage 7 | Plans d'achat and sharing | 4, its exit | Gate C |
| Stage 8 | Operations, privacy and readiness | 5's preparation | Gate D |
| Gate E | The controlled pilot | 5, Controlled local pilot | Gate E |

Milestone 6, the public and geographic rollout, comes after the pilot, from its own plan.

The founder alone passes a gate. At each gate:
- stop and post the evidence;
- put a short PDF report, readable on an iPhone, on the `evidence` branch under `gates/`, and link it in the PR;
- wait for his answer;
- record it in `docs/GATES.md`.

Nothing from a later stage merges before the earlier gate passes, except the parallel lanes described below.

Each stage starts with a short plan in `docs/plans/stage-<n>.md`, opened as its own PR. The plan lists:
- the slices in order, per lane, and the risks;
- the design handoff for the stage's states without a final frame, written by the app lane for all three lanes;
- anything needed from the founder, named exactly.

A stage is done when its user-visible paths, the API's authorization, the failure and recovery states, accessibility and the required tests are all present, migrations and their recovery are reviewed, and no critical promise in those paths is left unresolved. A screen without its backend enforcement isn't done. A backend endpoint without an understandable recovery screen isn't done either.

## Lanes

Three lanes run in parallel, each in its own Claude Code thread, from inside Stage 0 (ADR-014):

| Lane | Owns |
|---|---|
| **api** | `services/`, `packages/domain/`, `packages/contracts/`, `db/`, `tests/`, `tools/ops/`, `infra/` |
| **app** | `apps/mobile/`, `packages/design-tokens/` (after Stage 0's slice 3), `design/reference/` within ADR-021's exceptions, `docs/design/`, and the design handoffs for all three lanes |
| **web** | `apps/site/`, `apps/studio/` |

A fourth party designs: **Claude Design**, driven by the founder (`docs/DESIGN-HANDOFF.md`).
- At the start of each stage, the app lane writes one handoff for the stage's states without a final frame, the web lane's included. The web lane lists its states in the stage plan.
- Each lane builds from the renders and the contracts while the final frames are made.
- Nothing waits, and Claude Code designs nothing, except Founder Studio, which the web lane builds from the founder's redesign specification (ADR-066), so no handoff asks for its frames.

How the lanes fit together:
- **The contract is the seam.** Stage 0 writes the OpenAPI contract into `packages/contracts/openapi.json` and a mock server (Prism) that answers with the specs' fixtures (`docs/TECH-DESIGN.md` section 9).
    - The app and web lanes build every screen against the mock first, and switch to `dev` as each endpoint lands.
    - The api lane changes the contract only in its own PR. The other lanes regenerate their types from it.
- **`packages/domain` is the api lane's,** and the other lanes use it as it is: the money arithmetic, the time windows and the French formatting must be the same everywhere. A change they need goes under "Needs from the other lanes".
- **`packages/design-tokens` is the app lane's,** generated from the founder's tokens, and the web lane uses it as it is.
- **Shared documents.**
    - **No two lanes edit the same lines in normal work (ADR-037).** Each lane's own files:

        | Lane | Its own files, beside its folders |
        |---|---|
        | **api** | `docs/journal/api.md`, `docs/journal/log/api/`, `docs/progress/api.md`; and, for all lanes, `docs/journal/shared.md`, `docs/journal/log/shared/`, `docs/progress/shared.md`, the journal's hub `docs/JOURNAL.md` and `docs/plans/stage-<n>.md`'s index |
        | **app** | `docs/journal/app.md`, `docs/journal/log/app/`, `docs/progress/app.md`; the app families' rows and the known differences in `design/reference/INVENTORY.md` |
        | **web** | `docs/journal/web.md`, `docs/journal/log/web/`, `docs/progress/web.md`; the web families' rows in `design/reference/INVENTORY.md` |

        The exceptions, each handled below: the three logs (appends merge by union), the inventory when a handoff lands, the lockfile, and two open PRs of one lane. A cross-lane thread the coordinator starts writes `docs/journal/log/shared/`, `shared.md` and, where its work changes them, the hub and the rulebook, only under a freeze the coordinator declares.
    - **The journal:** each lane writes its state, its audit rows and its PR table in its own `docs/journal/<lane>.md`, and each log entry as a new file in its own `docs/journal/log/<lane>/` (`docs/JOURNAL.md`, "Rules"). What section 0 should say about a lane's work goes in that lane's state, under "For the orientation", and the api lane carries it over.
    - **Progress:** each lane keeps its own `docs/progress/<lane>.md`; `docs/PROGRESS.md` is their index.
    - **The inventory:** each lane edits only its own families' rows, except the app lane's design PR for a handoff, which writes each delivered state's final frame and `received` status in every family, web's included. The coordinator tells the web lane when that PR is open, and the web lane marks its states `built` after it merges, not alongside. Nobody writes totals in it (`python3 tools/ci/inventory_counts.py` prints them).
    - **The logs:** each lane adds to `docs/DECISIONS.md`, `docs/QUESTIONS.md` and `docs/LIMITATIONS.md` inside its slice PRs, at the end of each file, with the number the coordinator reserved. `.gitattributes` merges them by union, so two lanes' new items at the end merge cleanly in `git merge origin/main`. A lane edits in place only its own items (its ADR's status, its FQ moved to "Decided" as `docs/QUESTIONS.md` says, its limitation's row). Union also keeps both sides of a line two branches changed, silently, so after merging `main` read `git diff HEAD^1 -- docs/DECISIONS.md docs/QUESTIONS.md docs/LIMITATIONS.md`: a heading, number or row there twice is such a line; keep the right one. `ci`'s guard 3 (`tools/ci/log_numbers.py`) fails on an ADR heading, an FQ entry, a field line or a limitation's Limit cell kept twice, but not on a line inside an item's text.
    - **The lockfile:** on a `pnpm-lock.yaml` conflict, take `main`'s (`git checkout --theirs pnpm-lock.yaml`) and run `pnpm install`; never merge it by hand. The same for any generated file.
    - **After a merge:** when one lane's merge leaves another lane's PR behind, that lane merges `main` into its branch only if the PR conflicts or needs something new from `main` (below), and pushes once. Under these rules a conflict comes only from the lockfile or from two PRs of one lane.
    - **The rulebook documents** change only in their own PRs: the six sources, `CLAUDE.md`, `INVARIANTS`, `TECH-DESIGN`, `MILESTONES`, `GITHUB` and `DESIGN-HANDOFF`.
    - **CI configuration** (`.yamllint.yaml`, any `.gitattributes`, `.github/`, `.claude/`, `tools/ci/`) changes in a PR with nothing else but the logs (T58).
- **Requests between lanes** go in the asking lane's own `docs/progress/<lane>.md` under "Needs from the other lanes", naming the lane asked, and through the coordinator.
- **A branch behind `main`:** merge `main` into it (never rebase) and push once, only when the PR conflicts or needs something new from `main`.
- **Joint gates.** Gates 0 and A to D need all three lanes.
    - The lanes that finish first write their parts of the report and wait.
    - The lane that finishes last puts every part in one PDF on `evidence` under `gates/`, posts it in its thread, and links it from the PR that asks for the gate.
    - That lane also records the founder's answer in `docs/GATES.md` and in `docs/journal/shared.md`, "Gates".

How the three threads start and stay in step (ADR-014):
- **The start.** The api thread builds Stage 0's slices 1 to 4 alone, after the Stage 0 plan's environment checks.
    - The web thread starts once slice 4, the contract and its mock, has merged.
    - The app thread starts once the `app` workflow has run green, all its jobs included, on a check branch: a branch that never merges, holding a minimal Expo app, since `main` has no app before slice 9 (slice 7).
    - Until a thread starts, no session makes a branch in its lane.
    - The coordinator, the Claude in the project's chat, starts each thread once the founder agrees. Its messages are a colleague's requests, never the founder's approval.
- **Each thread checks its own session.** Hooks load per session, and a session has Node 26 and pnpm only once it installs them (`docs/TECH-DESIGN.md` section 11). So each thread runs the Stage 0 plan's environment checks when it starts: the journal hook, the CodeRabbit switch, `node --version` and `pnpm --version`. It records them in `docs/LIMITATIONS.md` in its first PR. Until its hook is confirmed, it runs `python3 tools/ci/journal_check.py --branch` before every push.
- **A freeze before every workflow PR.** That's each PR that adds or changes a file under `.github/workflows/`: Stage 0's slices 2, 7, 8b, 8c and 10, the later stages' workflows, and any fix found later.
    - Before one goes up, each running thread tells the coordinator it has no branch meant to merge, pushed or not, opened as a PR or not.
    - A thread with one finishes it, or sets it aside: it closes the PR with a comment linking the workflow PR, and re-applies the slice on a fresh branch from `main` once the workflow has merged.
    - No thread makes a new branch until the workflow PR has merged (`docs/GITHUB.md`, "Workflow files").
- **One merge at a time, each tested with the others' work.**
    - The founder approves a PR in its own thread. That thread merges it at the approved head, follows `ci` and `deploy-dev` on `main`'s new head to their end, and tells the other threads when the next PR may merge.
    - The next PR may merge once the one before it has passed `ci` on `main`, and its `migrate` and `deploy-api` jobs in `deploy-dev` have passed (ADR-074). So, while nothing fails, each merge's migrations and API reach `dev` before the next one's do (T59), and the next one doesn't wait for Studio's deploy, the site's or the Supabase probe.
    - If `ci` on `main` or any job of `deploy-dev` fails or is cancelled, that thread tells the coordinator at once, and nothing merges but the fix, until that job has passed on `main`'s head. If the stopped merge's API isn't on `dev` yet, the fix brings its migrations there together with its own, so the fix removes nothing from the schema (T59).
    - If another PR merged meanwhile, its deploy starts by itself once the failed run ends: nothing in `deploy-dev` asks how the run before it ended. The coordinator has it cancelled before its `migrate` starts (`gh api -X POST repos/beurni2/Mon-bro/actions/runs/<id>/cancel`), unless that merge is harmless or the fix. A run whose `migrate` has begun goes on to its end.
    - If the cure isn't a merge (an `ops` script, a setting, a failure that passes by itself), run `deploy-dev` again after it for `main`'s head (`…/actions/runs/<id>/rerun`), never for an older merge: `check-commit` refuses that one, and it can cancel the run that waits.
    - `main` doesn't require a branch to be up to date. So each other thread then merges `main` into its open branch if it conflicts or a contract change has merged (the app's and web apps' types are generated from `openapi.json`).
    - It pushes once, waits for `ci` (and `app` or `web`) on that head, and asks for the founder's approval again.
- **Numbers.**
    - No thread writes a PR number before GitHub has given it: until then, its log headings say `PR none` and its section 4 row `to open`.
    - FQ and ADR numbers are reserved through the coordinator before first use, and kept in the project's memory so that a new session finds them. Before using one, the thread also checks `origin/main` and the open PRs' branches.
    - Each new one goes at the end of its file.
- **One thread at a time on `dev`:** the `ops` scripts, the dev clock, the simulated partner's outcomes and the seeded accounts.
    - Before running any of them, a thread claims `dev` through the coordinator, which tells the other threads. It releases `dev` the same way when it's done.
    - Once `deploy-dev` exists, every merge to `main`, from any thread, migrates `dev`. So while one thread holds `dev`, the others run nothing on it and merge no PR, until it's released.
    - An `ops` script starts only while no `deploy-dev` run is running or waiting. They share one group, `ops-dev`, where GitHub keeps one waiting run, and a newer one cancels it.
- **`evidence`** is the one branch every thread and the `app` and `web` workflows push to.
    - A thread fetches it before adding files. If its push is refused, it merges `origin/evidence` into its copy and pushes again, never forcing.
    - The monthly reset needs the founder's yes, and the founder deletes the branch on GitHub (`docs/TECH-DESIGN.md` section 3). Before it, every thread pushes everything it has for `evidence`, and they agree through the coordinator to push nothing there, and nothing that starts an `app` or `web` run, until the fresh branch is up.
- **Shared files and spikes in Stage 0.**
    - In `docs/plans/stage-0.md`, each thread edits only its own slices' rows, and the thread that runs a spike edits only that spike's row. The api thread keeps the rest of the plan; the other threads ask for changes under "Needs from the other lanes".
    - SP1 is the app thread's, and SP2 and SP3 the api thread's, unless the plan says otherwise. The thread that runs a spike owns its report in `docs/spikes/`.
- **The journal.**
    - Up to the split of 9 December 2026 (ADR-037), the lanes wrote one file, `docs/JOURNAL.md`, in separate blocks; it keeps that history.
    - Since then: the api lane writes `docs/journal/api.md` and `log/api/`, and keeps `shared.md`, `log/shared/` and the hub; the app lane writes `docs/journal/app.md` and `log/app/`; the web lane `docs/journal/web.md` and `log/web/`.
    - `tools/ci/journal_check.py` checks that each entry file sits in its lane's folder and that each lane that added entries rewrote its own file's "Updated" line. The independent review checks that the branch touched no other lane's files (`docs/GITHUB.md`, step 3).
- **The founder's yes.**
    - Nothing on `CLAUDE.md`'s "Ask me first" list happens without the founder's own answer, in the thread that will do it, to that thread's own question. A yes given to another thread, or passed on by the coordinator or another Claude, isn't one.
    - Keys go only from the founder into GitHub, Fly, Supabase or Expo settings, never into a thread (`CLAUDE.md`, "Environment").

## Stage 0: Foundations and spikes → Gate 0

**Goal:**
- the skeleton runs in Expo Go on the founder's iPhone against `dev`, and Studio and the public site answer on `dev`;
- every PR goes through CI and an independent review;
- the contract and its mock exist;
- an iOS build reaches App Store Connect, and its processing state is read back;
- spikes SP1 to SP3 have retired the unknowns of the preview loop, the low-end phone and the time and money arithmetic.

**Build:**
- **The repository.** The pnpm workspace from `docs/TECH-DESIGN.md` section 3.
    - TypeScript strict, lint and format.
    - **The copy lint** over every string file. It checks:
        - the product names exactly, and "Mon Bro" (T47);
        - no "vous", "votre" or "vos" in buyer strings, and no "tu", "ton", "ta", "tes" or "toi" in merchant and Studio strings;
        - each status's words only under its own keys: "Tu participes !" and "Ton acompte est confirmé" only for a confirmed place, "remboursés", "Remboursé" and "Remboursement confirmé" only for a confirmed refund, "Prix final" only for a finalized price (T34, T37, T41);
        - French punctuation's no-break space before "!", "?", ":" and ";", and no amount or currency typed into a string instead of coming from the formatter (T48);
        - nothing from outside V1: "Force du Nombre", "Bons plans du jour" or a standalone "Déstockage" (T62).
    - The `evidence` branch made (`docs/TECH-DESIGN.md` section 3).
- **CI.** The `ci`, `app`, `app-preview`, `app-release`, `web`, `deploy-dev` and `ops` workflows (`docs/TECH-DESIGN.md` section 10), including the two `ci` guards and the journal tools' tests. `app-ios`, `deploy-prod` and `load` come with the stage that first needs them.
    - The session pushes workflow files itself, each in its own PR under a freeze (`docs/GITHUB.md`, "Workflow files"). Keep them thin, with their logic in `tools/ci/`.
    - Start from Tadayo's `tools/ci/` (ADR-018): its `ci_steps.py` already solves the guards and the Postgres bootstrap made like Supabase's, and its evidence pushes and contact sheets carry over.
- **The design tokens.** `packages/design-tokens`, generated from `design/reference/brand/tokens/mon_bro.json`: TypeScript for the app and CSS variables for the web apps, with a test that every value equals the founder's JSON.
- **The contract.** `openapi.json` for Stage 0's and Stage 1's endpoints, and the mock server with the specs' fixtures: Ben and Debby; the zones Gounghin, Pissy, Patte d'Oie and Ouaga 2000; the branches the specs name (Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000); the products and amounts the specs use. The date is Wednesday 2 December 2026 in Africa/Ouagadougou.
- **The database.**
    - **Bootstrap.** A bootstrap step creates the `monbro_app` role and the `app` schema it owns. In CI it also creates Supabase's `anon`, `authenticated` and `service_role`, and runs as a role made like Supabase's `postgres` (ADR-020).
    - **The first migration**, run as `monbro_app`, closes Supabase's data API: no grants for the public roles or `service_role`, and row-level security with no policies (ADR-012). The founder turns the data API off in the project's settings (his guide).
    - **Migrations** for identity and the geography entities of spec §26, with the constraints in `docs/TECH-DESIGN.md` section 7. Each later stage adds its own.
    - **The time module**, with the dev clock (ADR-011).
    - **The authorization module**, with unit tests over spec §32's principals and spec §18's branch roles.
    - **The privacy-matrix harness and the leak scanner**, running green on the routes that exist.
    - **The Supabase probe** (`docs/TECH-DESIGN.md` section 9), run on `dev` after each deploy.
- **Identity** (ADR-008):
    - `POST /v1/auth/code`, `POST /v1/auth/verify`, refresh, sign-out, and `GET` and `PATCH /v1/me`;
    - spec §32's limits, with answers that never say whether an account exists;
    - `dev`'s listed test numbers, with codes from a secret;
    - Studio's TOTP second factor, and a staff grant for the founder's account made by an `ops` script.
- **The app** (app lane, from slice 9).
    - The Expo project at the pinned SDK (ADR-007), with the Mon Bro name, icon and adaptive icon from `design/reference/brand/icons/` for the store builds, and Source Sans 3. Light only (FQ18).
    - Expo Router with the buyer's four tabs and their honest empty states, and the Espace Pro mode switch in Moi.
    - Welcome (B01) and sign-in (B02), built from spec with the tokens until handoff 1's frames arrive.
    - The Lab, with the components of ux §03 as handoff 0's component sheet draws them (built from spec until it arrives), at 390 points, 320 points and 200% text, with the fixtures.
    - The Expo Go check (T61).
- **The web apps** (web lane, from its start).
    - `apps/site`: a placeholder home with the wordmark, and the legal pages' places, without their texts until counsel's (FQ22).
    - `apps/studio`: staff sign-in with the phone code and the second factor, and an empty overview (S01).
    - Both with the tokens and a self-hosted Source Sans 3, and Playwright screenshots.
- **Deploy.** `dev` on Supabase and Fly in Paris, connected through the session pooler, and `deploy-dev` on every merge to `main`.
- **The App Store Connect upload.** `app-release` uploads an iOS build with the Mon Bro name and icon, and reads back its processing state (FQ26). It also attaches an Android APK, which the founder can install directly.
- **Confirm the environment.** Record each result in `docs/LIMITATIONS.md`:
    - whether Docker's daemon runs in the session, and whether it can pull;
    - whether the session can start a workflow by hand through REST;
    - whether it can read `main`'s branch protection;
    - whether the journal hook fires and the CodeRabbit plugin is off. Check this in the first session started after the starter-pack PR is merged: sessions start from `main`, and Claude Code reads project settings only when a session starts;
    - whether the session reaches the hosts in `docs/TECH-DESIGN.md` section 11, once the founder has selected the Mon Bro environment;
    - Node 26 and pnpm, pinned everywhere; the Expo SDK, with the stores' Expo Go versions on the day.

**A suggested slice order** (the Stage 0 plan settles it):
1. Unpack the starter pack, and run the environment checks.
2. `ci`.
3. The workspace, the design tokens and the copy lint.
4. The contract and the mock. Then the web thread starts.
5. The schema, time, authorization, the privacy matrix and the leak scanner.
6. Identity: phone codes, sessions and Studio's second factor.
7. The `app` and `app-preview` workflows, proved on a check branch. Then the app thread starts.
8. 8a, the image; 8b, `dev` and `ops`; 8c, `deploy-dev`.
9. The app's shell, the Lab and sign-in (app); the site's and Studio's shells with staff sign-in (web).
10. The `web` workflow (web) and `app-release` with the App Store Connect upload (app).
11. The spikes.
12. Handoff 0's design PR, once the founder has it back (app).

**Spikes.** Each gets a one-page report in `docs/spikes/` with its evidence. Spike code merges only if it's clean enough to keep.

| Spike | Prove |
|---|---|
| SP1 The preview loop | On the founder's iPhone, and on an Android phone if he has one: `app-preview` publishes a branch, and he opens it in Expo Go, signed in with the account that owns the project. He signs in with a `dev` test number against `dev`. Measured: the time from a push to the preview opening. A second branch's preview doesn't disturb the first. Recorded: what Expo Go shows when the SDK doesn't match, and the steps for him to follow each time |
| SP2 The low-end phone | Home's skeleton with the fixtures, on the emulator's 2 GB Android profile throttled to 1.5 Mbps and 250 ms round trips, and on a real low-end phone if the founder or a tester has one. Measured against spec §33: the first useful Home (target 3 seconds at p75) and the first viewport's bytes (target 250 KB). The report names what dominates: the bundle, the images or the API |
| SP3 Time and money | The time module's windows (the 24-hour quote, the campaign's `[open, close)`, the request's seven days) and `packages/domain`'s money arithmetic (F07's table at N = 7, 10, 17, 19, 20, 24 and 30; F09; F12's cap), property-tested and checked against an independent computation in Python. The dev clock moves `server_time` on `dev`, and a `prod` configuration refuses it (T5) |

**Gate 0 evidence:**
- Expo Go on the founder's iPhone: sign-in with a `dev` test number, the four tabs' empty states, Espace Pro's switch, and the Lab;
- the App Store Connect upload, with the processing state Apple gave it;
- Studio's sign-in with its second factor, and the site's placeholder on `dev`;
- the spikes' reports in one PDF, with the measured times;
- CI green, and the privacy matrix and leak scanner green on the routes that exist;
- the Supabase probe's result on `dev`: every REST, GraphQL and Storage call refused or empty, and the data API off;
- a PR that went through the independent review, with every finding fixed or answered;
- `main`'s branch protection read back from GitHub, matching `docs/GITHUB.md` ("Check the protection");
- the Lab beside handoff 0's component sheet, if it's back; otherwise the tokens beside the founder's JSON.

## Stage 1: Geography, accounts, branches and catalog → part of Gate A

- **api:** spec §2, §9, §18 and §26, and §19's market, catalog and verification queues.
    - Localities and zones, with activation by switch; Mes zones (`PUT /v1/me/zones`), keeping existing coverage (T17); a guest's temporary zones.
    - The buyer's profile: name, city, zones, optional interests.
    - Merchants and branches (one active zone each, address, hours), staff grants with spec §18's roles, and capabilities resolved per action (T20).
    - Verification states: draft, submitted, needs information, approved, restricted, rejected. Campaign eligibility is kept apart from ordinary approval.
    - The catalog: products, variants (brand or grade, pack count, net amount, unit), aliases, category schemas, equivalence keys, and shops' proposals of missing entries.
    - The stock ledger: receiving, counting and shelf sales (T22).
    - Feature switches by zone, branch and feature.
    - Privacy-matrix rows for every route. Tests: A14 in part.
- **app:**
    - Identity and preferences: B01 to B03.
    - Home's first form, with a sparse market and stale data (B04); profile and Mes zones (B29).
    - Espace Pro: registration (M01), verification (M02), mode and branch (M03), catalog (M07), inventory (M11), storefront and branches (M20), staff (M21).
- **web:**
    - Studio: overview and geography, with a preview of the affected branches before a zone changes (S01); catalog review and merges with history (S02); merchant verification (S03); permissions and switches, in their first form (S14).

## Stage 2: Trouve-moi ça, reservation and pickup → Gate A

The spec's milestone 1 exit: "One buyer finds an item, reserves the last unit, collects it and sees a verified receipt."

- **api:** spec §4, §5, §14 and §20's reviews.
    - Requests: the composer's validation, revisions, zone snapshots, dispatch deduplicated per branch, seven-day expiry and explicit renewal (T26).
    - Offers: versions, threads and messages with delivery ids (T10, T27).
    - Matching, in spec §5's order (T28).
    - Global search, on Postgres full-text search.
    - Reservations, allocated in one transaction, and the pickup credential (T23, T13).
    - Redemption in one transaction, receipts and reviews (T25).
    - Support cases in their first form; Studio's buyer support and request moderation.
    - Tests: A01 to A05, A08, A10, A14.
- **app:**
    - Search (B05); the request composer, zones and preview (B06, B07); Recherches (B08); comparing offers and the private thread (B09).
    - Reservations, pickup with the code, and the receipt and review (B22 to B24); support (B30); a shop's storefront (B31).
    - Espace Pro: the dashboard, with pickups, exceptions and requests first (M04); Demandes (M05); the private offer (M06); reservations (M12); the fulfilment board (M16); the counter handover (M17).
- **web:** Studio's buyer support (S04) and request moderation (S05); the public storefront (W03).

**Catalog v2 and strict eligibility, before the requests** (ADR-044, ADR-045, ADR-050; cat §2 to §8, §14.3 phases A to C; `docs/plans/ai-catalog-r1.md` section 6). The lists above are the V1 sources'; these change them:
- **api:** catalog v2 (identity, schemas, aliases, shop types, versions, approved photographs with the worker's derivatives), Mes produits and submissions v2 (FQ54), and the eligibility predicate (T65) with the privacy matrix's new roles, in two slices before the requests. Requests name a catalog identity with structured requirements (T64; FQ55, FQ66); dispatch is the predicate's, with no category matching; an offer starts from an active registration and snapshots the catalog version and image (T72); a request's results are its private offers alone (T66; FQ51); search is Trouve-moi ça's (FQ52), from exact, alias and full-text retrieval. Tests: CAT-01 to CAT-07, CAT-10 and CAT-11 in their deterministic parts.
- **app:** M07 becomes Mes produits (cat §5.2); B05 to B07 start from the catalog, with official photographs, the category's attributes and the honest count of eligible branches; M05 and M06 show the matched registered product; official and actual-item photographs labelled apart (T71).
- **web:** S02's catalog editor, photo library with rights, proposals queue with "needs information" and consent, and the mobile card preview (cat §3).

**Gate A: a shop answers, and a buyer collects.** The founder checks, in Expo Go and on Espace Pro:
- Ben's television request with a private 150 000 F budget, and the shops' view without it (A03; UX02);
- two shops' private offers, compared on equal terms;
- the last unit reserved while a second attempt loses with a clear message (A08);
- the counter handover with the buyer's code: a wrong branch or code refused, a repeat returning the same receipt (A10; UX09);
- the receipt;
- the report: the privacy-matrix and leak-scanner results for these routes, the zone expansion reaching only new branches (A02), and a revision suspending an old offer (A04);
- strict eligibility on `dev`: a shop registered for electronics only doesn't see Ben's television request, by list, detail or a guessed id (CAT-01, CAT-03); a branch that registered the 43″ Wi-Fi television in Ben's zone sees it, while a 32″, an unknown-Wi-Fi or a used-only registration doesn't (CAT-02, CAT-03); a pending submission grants nothing, and its approval with consent activates the registration once (CAT-04); the matrix's new roles all denied.

## Stage 2A: AI guidance and voice for Trouve-moi ça → no gate of its own

After Gate A, with its own plan, `docs/plans/stage-2a.md` (ADR-050; ai §19.1 steps 1, 3's semantic part, 4 and 5's cloud part; `docs/plans/ai-catalog-r1.md` section 7). It needs from the founder a Cloudflare account with a token limited to Workers AI, in Fly's secrets under the names the plan gives; FQ59's approval for `dev` and `api.cloudflare.com` and `developers.cloudflare.com` in the environment were given on 11 December 2026.

- **api:** the AI module (ADR-047): sessions and messages, mode-bound routes, validation and the repair rule, prompt and schema versions, the scoped cache; the provider adapter behind its fake; embeddings with pgvector, indexing jobs and hybrid retrieval (ADR-048); usage and cost events, kill switches as feature switches, budget alerts (FQ63); cloud transcription with consent and cleanup (T70); the evaluation harness with its synthetic cases (FQ62). Tests: ai §18.2's items for guidance, voice and the provider's failures.
- **app:** guided composing (processing, clarification, catalog photo choices, review, no match, the manual form); voice in Expo Go through cloud transcription (permission, consent, recording, the editable transcript, unclear speech, denial, retry, typing instead); Mes produits' text and voice search; M06's guidance from the shop's compatible registered products.
- **web:** S13's AI usage, cost, latency and errors by mode, and searches without results; S14's model and prompt versions, kill switches and budgets; S02's vocabulary and the index's status.

There's no gate: the founder tries each flow on `dev` as it lands, on the fake adapter until FQ59's yes, then with synthetic text and recordings only until counsel's review (FQ22); Gate B's report carries Stage 2A's evaluation results.

## Studio's redesign (web lane) → no gate of its own

The founder's specification of 22 December 2026 (`docs/mon-bro-studio-redesign-spec-v1.md`; ADR-066) rebuilds how Founder Studio is laid out and navigated: six areas, one list, one record page. It adds no feature and changes no permission, record or decision. The web lane carries it in the slices of `docs/plans/studio-redesign.md`, after Stage 2A's own slices and beside the other lanes' work.

- After slice 3, the founder looks at the menu and the five main screens on `dev` before the rest moves.
- Nothing waits for it. A Studio page that a later stage needs (S05's sampled prices in Stage 3, S07 and S09 to S12 in Stage 4) is built in the new Studio, in the place `docs/plans/studio-redesign-map.md` keeps for it.
- Gate B's report shows Studio as redesigned.

## Stage 3: Le Prix du Jour, alerts and favourites → part of Gate B

The spec's milestone 2 exit: "Debby sees a fresh price expire, gets a private answer and can distinguish it from a public quote."

- **api:** spec §6 and §20.
    - Retail quotes: per-row confirmation with the server's time, history, availability (T2).
    - The comparison: an exact variant, sorted by price, then recency, then id, with the branch count and price range.
    - Demander le prix: inquiry subscriptions, coalescing, a private answer, and a general answer only on explicit confirmation (T11).
    - Alerts with target hits, favourites, and savings records with evidence (T45). Conditional tier hits come with Stage 6.
    - One opportunity identity within Le Prix du Jour, its alerts and Home's Prix du Jour section; no campaign beside a quote and nothing across features (T66; FQ51).
    - Le Prix du Jour's guidance: variant identification by text or voice; only variants Studio enabled for it compare (ai §8.1; cat §9). Demander le prix reaches only eligible registered branches (T65; ai §8.2), and needs a published comparable variant (FQ68).
    - Tests: A06, A07, A12, A13, CAT-07.
- **app:** the catalog (B10), the comparison (B11), the inquiry (B12); alerts (B25), favourites (B26), savings (B27); Espace Pro's price checklist (M08), from Mes produits (ai §8.3; cat §9.2), and inquiry answer (M09).
- **web:** Studio's moderation of sampled retail prices (S05), and catalog upkeep (S02).

## Stage 4: Money infrastructure, with the simulated partner → Gate B

The spec's milestone 3 exit: "Validate partner evidence for full/partial returns, uncertain debit, reversals and conditional settlement." Here, the evidence is the simulated partner's, labelled as synthetic (T44).

- **api:** spec §15 to §17, §27 and the money parts of §30 and §31.
    - The partner adapter's interface, and the simulated partner (ADR-009).
    - Payment attempts, the provider inbox and status recovery (T56).
    - The journal (T40), refunds (T41), reconciliation and statement imports, settlement batches and holds (T42), disputes and cases.
    - Exceptional manual release, disabled (T43).
    - The incident dashboard's measures (spec §33).
    - Tests: the adapter's and the journal's halves of F04, F12, F13, F14 and F16. The campaign halves come in Stage 6.
- **app:** Mes paiements (B28); support from a payment's reference (B30); Espace Pro's finances (M18) and cases (M19).
- **web:** Studio's disputes (S07), payment lookup (S09), refund exceptions (S10), settlement (S11) and reconciliation (S12).

**Gate B: prices that tell the truth, and money that adds up.** The founder checks, with the dev clock:
- a price confirmed, then leaving the comparison at exactly 24 hours, and "Demander le prix" taking its place (A06; UX03);
- a private answer beside a public quote, each labelled (A07);
- the simulated partner: a debit; a timeout and its recovery; a duplicate callback; a partial and a full refund, one timing out and retried with the same instruction; a statement with a mismatch that blocks a payout (F13); a dispute that holds a settlement (F14);
- the journal balanced at every step, and S10's refund investigation (UX10);
- every screen and report marked as synthetic.

## Stage 5: Store apps, push and links → part of Gate C

The store switch (ADR-007). It needs from the founder: the domain (FQ15), the bundle id and package (FQ16), the push providers' approval (FQ12), a Google Play Console account (FQ24), and TestFlight builds that reach testers (FQ26).

- **app:**
    - Preview and store builds from `app-release`. Previews take EAS Updates on their own channel, and production builds take none.
    - Push registration and preferences; universal links and Android App Links for the site's hosts, opening the same authorized object (T16); "Continuer dans Mon Bro".
    - The Expo Go rule lifts (T61), and every native module still needs the founder's approval when it sees personal data (T63).
    - An older version stays on phones from here on: a row with a value it doesn't know is left out and said, and the rest of its list shows (`apps/mobile/src/api/shapes.ts`, where one such value refuses the whole list today).
    - What the phone keeps (a draft and its budget, the pages read offline) stays out of the backup the phone makes of itself (T8, T13), tried on a real one.
    - One page with the notices of the open-source packages and of the font, generated from the lockfile.
    - On-device speech recognition, used only where the device reports support, with consented cloud transcription otherwise (ADR-049; T70); the voice states on the store builds.
- **api:**
    - Push from the worker through FCM and APNs: one intent per recipient, event and purpose, attempts recorded, nothing private in a payload (T46).
    - Device token registration and removal; spec §21's event families for requests, inquiries and merchant work.
    - The contract says how an app treats a value it doesn't know, and whether the server can ask for a newer app: a question for the founder first.
- **web:**
    - The app-linking files on the domain.
    - Share images made from the brand's templates, starting with the storefront (W03).

## Stage 6: Plans d'offre → part of Gate C

- **api:** spec §10 to §13, §27, §30 and §31.
    - Campaigns and editions, validated (T31); pools (T23).
    - Quotes, participations, holds, consent records and payment attempts through the partner adapter (T32 to T35).
    - Capacity and full (T37); cancellation before the cutoff.
    - The close (T36); outcomes, refunds and fulfilment; the campaign's journal postings and settlement conditions.
    - Studio's campaign and stock inspection (S06).
    - Paid joins on in `dev` only (T44).
    - A Plan d'offre from a registered product, with its approved image and an immutable snapshot (T72; cat §10.2); its publication waits without an identity or image (FQ67). Guided terms with ai §10.1's deterministic checks; uniform factual cards and plan explanation keys (T73; ai §10.2, §10.3).
    - Tests: F01 to F16, A09, A11 (inside Les bons plans, FQ51), A13's other half (a refund corrects a saving once), P07, CAT-08 and CAT-11.
- **app:**
    - The Plans d'offre tab (B15); the campaign's detail, checkout review, the partner's page (simulated), payment status, my participation and the outcome (B16 to B21); pickup with a deposit or a prepayment (B23).
    - Espace Pro: the campaign editor (M13), its progress (M14), its close (M15) and fulfilment (M16), and deposit balances at the counter (M17).
- **web:** the public campaign page (W01) with its share image, and Studio's campaign and stock view (S06).

## Stage 7: Plans d'achat and sharing → Gate C

The spec's milestone 4 exit: "Demonstrate 47 interests, three proposals, zero automatic commitments, followed by an individually confirmed payment and each settlement outcome."

- **api:** spec §7, §8, §21 and §29.
    - Buying plans: creation with the creator's membership, coverage and display-name consent.
    - Memberships with their zones, replaced with a version check (T18); the branch's zone demand (T12).
    - Linked proposals: a Plan d'offre published in answer, or one the shop already runs (ADR-111); the proposals list, flagged in or out of the member's zones; the plans a buyer started or joined.
    - Closing and moderation; what a member reads when a shop in their zones answers, and its push once Stage 5 has sent the first.
    - The similar-plans check, never joining automatically (ai §9.2; cat §10.1); per-participant eligibility with distinct counts (T65; ai §9.3); share cards with approved images (T71); ai §18.2's fifth item (similar plans never joined, overlapping zones counted once, one place a buyer in each offer: ADR-112). No model, no search and no index of plans in this stage (ADR-110).
    - Tests: P01 to P07, and spec §8's zone checks (19 of 47 to 20 of 47; leaving gives 46).
- **app:** the Plans d'achat tab (B15); creating, joining, comparing proposals and Mes plans (B32 to B35); Espace Pro's answer to a buying plan (M23); sharing through the system's share sheet.
- **web:** the public buying plan (W04) with its share image, and Studio's moderation of buyer-authored plans (S05).

**Gate C: Les bons plans, end to end, on the store builds.** The founder checks, on store builds, with the dev clock and the simulated partner:
- Debby's plan with 47 interested buyers (seeded) and three proposals, and Ben joining at no cost (P01; UX04);
- the zone expansion from 19 to 20 of 47 (UX13);
- Ben paying a 3 000 F deposit, the tiers moving, and the close on 4 December at 18:00, with the final price and the balance to pay at pickup (UX05);
- a full-prepayment edition with its 5 000 F refund pending, then confirmed (UX08);
- a push on a store build, and a WhatsApp link that opens the campaign in the app (UX01);
- the screens PDF: every state's final frame or render beside its snapshot, with the differences listed, and no state left "built from spec" without a stated reason.

## Stage 8: Operations, privacy and readiness → Gate D

- **api:** spec §19's remaining queues, §32, §33, §35 and §39.
    - Account deletion and retention, telling the user what remains and until when; the data inventory (spec §32).
    - The restore drill (RPO and RTO; the files, the roles' passwords and the keys too, `docs/TECH-DESIGN.md` section 8), the load rehearsal, and the incident dashboard. The rehearsal includes Studio's held sales with tens of thousands not yet paid out, and lists over thousands of shops (`docs/plans/stage-6-quick-lists.md`, section 5).
    - A quick way back to the version before, tried once on `dev` (T59), and the log kept for longer than Fly keeps it, with the founder's approval if another service keeps it (T63; `docs/plans/stage-6-service-page.md`, section 5).
    - A clock that isn't GitHub's for the check that warns the founder (FQ152), whose timer can be hours late while nobody works on Mon Bro. An outside service for it needs the founder's yes.
    - The measurement events and the pilot report.
    - The real partner's adapter, if one is contracted (FQ21): its sandbox scenarios, then a controlled live debit, full refund, partial refund and settlement.
    - `prod`, and the threat review.
    - The AI release gate: ai §18.1's targets on the evaluation set and the consented voice corpus (FQ62); the catalog's gates (cat §16.3): zero unauthorized access to demand and zero unapproved public images in the security tests. Bulk import (FQ57); AI cost and feature controls; the provider's terms and retention reviewed with counsel (FQ59, FQ22); the pilot's catalog seeded with real photographs (FQ56, FQ58).
- **app:** deletion's impact (B29); Pro's entitlements as FQ10 decides (M22); the accessibility pass with TalkBack and VoiceOver; speed on a 2 GB Android.
- **web:** Studio's announcements (S08), business and analytics (S13), and permissions and controls in full (S14); the legal pages with counsel's texts (FQ22); the WCAG 2.2 AA audit.
- **Readiness:**
    - notices and terms, stored by version (spec §32);
    - `prod`, with its data API turned off by the founder and the Supabase probe green on it, and no key that reaches it available to a run on any branch but `main`;
    - the store listings and privacy details;
    - review accounts that work without the founder's own data.

**Gate D: ready for the pilot.** Spec §39's release evidence, as far as it can exist before a contracted partner:
- product and privacy: the television request walkthrough, with accessible and denied answers for a buyer, staff, a competitor and a guest;
- price and stock: rice confirmed, past 24 hours, a private answer; the last unit's race; an offline shelf sale reconciled with a count;
- money and concurrency: debit success and failure, a duplicate notification, an abandoned hold, a cancellation at the cutoff, the last seat's race, reversals and repeated closes, on the simulated partner, labelled;
- operations and usability: a merchant finding a pending payout, a cashier confirming a pickup, a buyer recovering after a lost connection, on budget Android and on iOS;
- restore and rollout: new joins disabled while obligations continue, a backup restored and replayed, balances reconciled.

The founder also checks:
- the accessibility report;
- the load rehearsal's report;
- the field pass of the 13 prototype scenarios with five shoppers and three merchants across two zones (ux §28), which he runs;
- counsel's answer (FQ22) and the partner's state (FQ21);
- `prod` created, with the Supabase probe's result on it.

## Gate E: the controlled pilot

The spec's milestone 5: "First live campaign uses mandatory mobile-money-backed participation. Reconcile every paid pilot transaction." It starts only:
- with a contracted partner whose evidence is recorded (T44; FQ21);
- with counsel's go (FQ22);
- with merchant training, support coverage, complaint terms and monitoring in place.

Gate E's evidence:
- the first live campaign;
- every paid pilot transaction reconciled;
- each pilot day closed with a per-merchant stock, counter-cash and partner reconciliation (spec §39).

If no partner is contracted, the pilot can test ordinary shopping only (Trouve-moi ça, Le Prix du Jour and buying-plan interest), labelled as such. An unpaid group reservation is never presented as a campaign pilot (spec §34).

During the pilot, Claude Code works only on fixes and on what the pilot's reports show, each through the normal PR loop.

## After the pilot

The next release is planned from the pilot's evidence, in its own PR, for the founder's approval. It starts from:
- the spec's milestone 6: the public and geographic rollout, zone by zone, as supply, pickup and financial controls allow (spec §34);
- a staging environment;
- Pro's paid entitlements, once the founder approves the limits and pricing (spec §35; FQ10).

## Definition of done (every PR)

- It does what the spec section says, and keeps every invariant it touches.
- Tests cover the logic, and `ci` is green (once it exists). A new route has its privacy-matrix rows and passes the leak scanner.
- **For anything visible:**
    - snapshots on the `evidence` branch, linked from the PR, beside their frames or renders and checked against the UI/UX spec's contracts;
    - `design/reference/INVENTORY.md` updated;
    - the handoff written for any state without a final frame.
- **It's documented where needed:** `docs/DECISIONS.md`, the lane's `docs/progress/<lane>.md`, `docs/QUESTIONS.md`. Every commit has its entry file in `docs/journal/log/<lane>/`.
- **An independent review** by a fresh subagent, with every finding fixed or answered in the PR (`docs/GITHUB.md`).
