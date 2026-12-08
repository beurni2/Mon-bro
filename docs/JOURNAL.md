# Mon Bro journal

This is the one document that tells a reader everything about Mon Bro: what it is, how it's built, where the work stands, what comes next, and the proof behind every claim. It's written for a reader who has never seen the project: a new Claude Code session, another agent, the founder or an auditor. Read with the files it names, it's enough to start work at once, or to audit the whole project.

**Every commit updates it, in the same commit.** Two checks hold this:
- the hook in `.claude/settings.json` (`tools/ci/journal_hook.py`) refuses a commit that leaves the journal out;
- the `ci` guard (`tools/ci/journal_check.py --branch`) refuses a branch whose journal lacks an entry for one of its commits, leaves a field empty, changes an old entry or drops an audit row.

## How to read it

| You are | Read |
|---|---|
| New to Mon Bro, or another agent | Section 0, then section 1. With them you can start work |
| Resuming work | Section 1 (the shared block and your lane's), then your lane's newest log entries |
| Reviewing or auditing | Section 5, which says how; then sections 0, 2 and 4, and the log |
| The founder | Section 1: "Next, in order" and "Blocked or waiting for the founder" |

## Its six parts

0. **Orientation:** what Mon Bro is, how it's built, where everything is, who does what, the rules that matter most, the decisions in force, and where the build departs from its sources. It changes rarely; a commit that changes anything it describes updates it.
1. **State of the project:** rewritten, not appended, at every commit: where things are, what works and was verified, what's in progress, what's next in order, what's blocked, and how to run and check everything. A reader who stops here knows where the project stands.
2. **Audit map:** one row per invariant (T1 to T63), per acceptance test (A01 to A14, P01 to P07, F01 to F16), per prototype scenario (UX01 to UX13) and per spec section with code: where it's enforced, where it's tested, and its status. An auditor starts here.
3. **Log:** one entry per commit, newest first, append-only: what changed, why, what was verified and how, what wasn't, the decisions, and the next step.
4. **Pull requests, gates and evidence:** one row per PR and per gate, and where every kind of evidence lives.
5. **How to audit this project:** the steps for an independent reviewer who has never seen it.

## Rules

- **Write for a stranger.** Name files and functions, commands, test names, PR numbers, evidence paths, spec sections and screen ids. No "as before", no "see chat", no "the usual": a reader has only this journal and the repository.
- **Facts only.** "Verified" means you ran it, and the entry says what you ran and what it showed. "Not verified" is written as such, with the reason and who can check it. Never claim a check you didn't run.
- **What each commit updates:**
    - section 1, always (your block);
    - section 2, for every invariant, acceptance test, prototype scenario or spec section the commit touched;
    - section 3, always: one new entry with all six fields;
    - section 0, when the commit changes anything it describes;
    - section 4: your PR's row in your last commit before you open it, and its number and review findings in the commit that records the review; a gate's row when its report is posted; and a new kind of evidence when it appears.
- **Every field of an entry is filled:** Did, Why, Verified, Not verified, Decisions and questions, Next. Where a field has nothing, write "None"; never leave it out. The `ci` guard checks this.
- **Keep an entry to what a reader needs,** usually under 300 words. Long detail goes in the PR or the plan, linked from the entry.
- **"Next" can be carried out as written:** the command to run or the file to open, and what done looks like. Then a session that has nothing but this journal can carry on.
- **Your block's first line** is `**Updated:** YYYY-MM-DD HH:MM UTC, <branch>`, rewritten at every commit. The `ci` guard checks that it changed.
- **Three lanes, separate places.** The state has a shared block and one block per lane, the log has one section per lane, and section 4 has one PR table per lane, so the lanes' edits stay apart.
    - Until the web thread starts inside Stage 0 (ADR-014), the api thread is the one session. It writes the shared block, the Stage 0 log (lane `shared`) and the first PR table.
    - From then on, the api lane keeps the shared block and section 0. Each lane edits section 0's lines and the shared block's lines about its own work: the app lane's are the app, the design, the store builds, the `app` workflows and the app's tests; the web lane's are the site, Studio, the `web` workflow and the web tests.
    - Each lane rewrites only its own block, adds entries only to its own log section and PR table, and updates only the audit rows its work touches.
    - When a merge brings a conflict here, rebuild from the two whole versions, `git show :2:docs/JOURNAL.md` (yours) and `git show :3:docs/JOURNAL.md` (theirs), not from the conflict markers: git pairs identical lines such as "**Not verified:** None." across entries, so its hunks can split an entry from its fields.
        - In the log and in section 4, keep every entry from both sides, each once and whole.
        - In the audit map, a row two lanes changed becomes one row that keeps both lanes' entries (where enforced, where tested, notes), with the less advanced status until both halves are done. Never leave a row in twice.
        - In the state, rewrite your block so it's true after the merge. In the shared block and section 0, keep the other lanes' lines as `main` has them.
        - Then run `python3 tools/ci/journal_check.py --all`.
- **On `main`, the journal is as of each PR's last commit.** A merge isn't written here; `git log --oneline origin/main` lists what merged, and each squash commit ends with its PR number.
- **The log is append-only.** Never shorten or edit an old entry; the `ci` guard checks that every old line is still there. Correct a mistake with a new entry that names the one it corrects.
- **Never delete an audit-map row.** Its status can go back (from `tested` to `built`, say), with the reason in the log.
- **No secrets** (keys, tokens), no real person's phone number, budget, code or payment data, and no personal data, ever.

---

## 0. Orientation

What doesn't change from commit to commit. **Last checked against the repository:** 2026-12-06, by the api thread's Stage 0 plan (PR #2).

### 0.1 What Mon Bro is

Mon Bro is a marketplace for shoppers and shops in Burkina Faso, in French, with amounts in whole F CFA (spec §1). Its line is "Cherche mieux. Compare les prix. Paie moins, ensemble." Every priced item names its physical branch. It was called Faso Bro until 3 December 2026, then Allo Bro until 5 December; nothing in the repository uses those names but the records of the change (`docs/reference/README.md`).
- **Trouve-moi ça.** A buyer describes what they want, with a total budget that stays private, and picks zones. Eligible branches answer privately, blind to each other. The buyer compares, reserves, checks the goods at the counter and shows a pickup code (spec §4, §5, §14).
- **Le Prix du Jour.** For an exact product and pack, the retail prices that branches in the buyer's zones confirmed in the last 24 hours, with each confirmation's time. With none current, "Demander le prix" asks privately (spec §6).
- **Les bons plans.** A Plan d'achat is buyer-created demand: free to join, each member choosing where they can collect, with no money and no stock moved. A Plan d'offre is a shop's campaign: stock, ordered price tiers, a deadline, and one payment model, a deposit or full prepayment by mobile money through an authorized partner. At closing, everyone pays the one final price of the tier reached (spec §7 to §13).
- **Espace Pro** is the shops' professional mode inside the same app: requests, offers, prices, campaigns, the counter and finances, scoped to the active branch (spec §18). **Founder Studio** is the founder's web console for markets, the catalog, verification, money and cases (spec §19). **Public pages** let a campaign, a buying plan or a shop be shared (spec §21).
- Outside V1: standalone Déstockage, Bons plans du jour and La Force du Nombre (spec §1).

The first build is an Expo React Native app for Android and iOS, previewed in Expo Go until Stage 5's store builds, with Studio and the public pages on Next.js, on a TypeScript API, for a controlled pilot in Ouagadougou (ADR-001, ADR-007). No payment partner is contracted yet, so money runs on a simulated partner in `dev`, labelled as such (ADR-009, T44).

A reader of this section can say who sees a buyer's budget (only the buyer and the server), what a buying plan costs to join (nothing), and when a campaign's price is final (once, at its close).

### 0.2 How it's built

| Part | What it is | Decided in |
|---|---|---|
| The app | Expo (React Native), TypeScript, Expo Router: the buyer's four tabs and Espace Pro's five, in one app, at Expo SDK 58, the SDK of the founder's App Store Expo Go (58.0.8) | `docs/TECH-DESIGN.md` sections 1, 2 and 4; ADR-001, ADR-007 |
| Previews and store builds | Expo Go, through EAS Updates the `app-preview` workflow publishes, until Stage 5; then store builds. iOS uploads to App Store Connect from Stage 0; TestFlight waits for FQ26 | ADR-007; FQ5, FQ26 |
| Web | Two Next.js apps: `apps/site` (public pages, legal pages) and `apps/studio` (Founder Studio, with a second factor) | section 5; ADR-025 |
| Server | A Fastify API and a worker in one image on Fly.io, Paris, with plain SQL and an OpenAPI contract generated from TypeBox | sections 6 and 7; ADR-003, ADR-005, ADR-024 |
| Data | Supabase Postgres and Storage, Paris, with the tables in an `app` schema owned by `monbro_app`. Supabase's own data API is off, and a probe checks it after every deploy | ADR-003, ADR-012; T15 |
| Identity | The API's own: phone numbers and one-time codes through an SMS adapter (provider: FQ11), rotating sessions, a TOTP second factor for Studio | ADR-008; T21 |
| Money | The partner adapter of spec §15, with the simulated partner in `dev`; a double-entry journal mirroring the partner; refunds, reconciliation and settlement controls | ADR-009; T34 to T44 |
| Files | Private buckets read through short-lived URLs after the authorization check; public derivatives for merchandising photos | ADR-010; T14 |
| Time | The database's clock, read after the locks; Africa/Ouagadougou for display; a clock only `dev` can move | ADR-011; T1 to T5 |
| Design | The founder's brand V1 and Claude Design's frames, through handoffs from the app lane; Claude Code never designs | ADR-006; T50; `docs/DESIGN-HANDOFF.md` |
| Building without a Mac | Cloud sessions build and test everything but the native screens. The `app` workflow builds an Android APK on Linux runners and screenshots every state on the emulator with Maestro; `app-ios` and `app-release` use macOS runners; the screenshots come back on the `evidence` branch. The app's side, which `app` and `app-preview` need (slice 7): a `lab:states` script printing `[{"id", "reference"?}]` (ids of letters, digits, `-` and `_`; a reference is an image under `design/reference/`, never a link; at most 150 states, as the three displays must fit the emulator step's time); each state at `<scheme>://lab/<id>`, showing an element with `testID` `lab-ready-<id>` once ready; the static `app.json` alone (no `app.config` of any kind), with `scheme`, `android.package` and `runtimeVersion` `{"policy": "sdkVersion"}`; and `expo-updates` among the dependencies | section 2; ADR-026 |
| The workspace | pnpm 12.26.0 and Node 26; TypeScript 6.0 strict, ESLint with typescript-eslint, Prettier, Vitest; TypeScript run by Node itself. All copy in string files (`strings/<audience>.json`), checked by the copy lint | ADR-028, ADR-029 |
| Environments | `dev` from Stage 0, for every session and the founder's previews; `prod` from Gate D | section 8; ADR-004 |

### 0.3 Where everything is

The layout as Stage 0 builds it. The starter pack holds only `docs/`, `design/`, `tools/ci/`, `.github/pull_request_template.md`, `.claude/settings.json` and the files at the root; section 1.1 says what exists now.

| Path | What lives there | Lane |
|---|---|---|
| `apps/mobile/` | The Expo app (buyer and Espace Pro), its fixtures, the Lab, tests and Maestro flows | app |
| `apps/site/`, `apps/studio/` | The public and legal pages; Founder Studio | web |
| `services/api/` | The API and the worker (`@monbro/api`): modules, the authorization and time modules, serializers, adapters. From slice 5: Fastify 5.12.8 with the contract's operations registered as routes, postgres.js 4.2.0 | api |
| `packages/domain/` | Money and tier arithmetic, time windows, state machines, eligibility order, French formatting | api |
| `packages/contracts/` | The v1 contract: TypeBox schemas and operations as data (`src/`), the specs' fixtures (`src/fixtures/`), the generated and committed `openapi.json`, the errors' French messages (`strings/shared.errors.json`) and the Prism mock (ADR-031); changed only in the api lane's own PR | api |
| `packages/design-tokens/` | The tokens, generated from the founder's `mon_bro.json` | the one session in Stage 0, then app |
| `db/`, `tests/` | Migrations (`db/migrations/`, run by `services/api/src/db/migrate.ts`), the bootstrap (`db/bootstrap.sql`), `dev`'s clock (`db/dev/dev_clock.sql`) and seeds; integration tests, the privacy matrix, the leak scanner, concurrency, acceptance, load (`@monbro/tests`: `test:db` and `test:privacy`, which `ci`'s `postgres` job runs) | api |
| `tools/ops/`, `infra/` | `@monbro/ops`, the scripts the `ops` workflow runs against `dev` (slice 8b: `node tools/ops/src/main.ts <script>`); deployment files: `infra/api/Dockerfile` and its allowlist (slice 8a) | api |
| `tools/ci/` | The scripts CI and the journal hook run, with their tests | CI-configuration PRs only (T58) |
| `tools/lint/` | The ESLint rule `monbro/no-inline-copy` (ADR-028), wired into `eslint.config.js` for every `apps/**/*.tsx`; tested in `apps/site/src/no-inline-copy.test.ts`. Not in `docs/TECH-DESIGN.md` section 3's layout: raised in the slice 9 (web) PR | web (slice 9), then any lane, only stronger |
| `.github/`, `.claude/`, `.yamllint.yaml` | The PR template and the workflows; Claude Code's project settings; the YAML lint settings | CI-configuration PRs only |
| `design/reference/` | The renders (`ux-v1/`), the founder's brand (`brand/`), Claude Design's deliveries and the files made from them (`claude-design/`, `components/`, `screens/`), and `INVENTORY.md` | app, within ADR-021 |
| `docs/` | The sources, the rulebook, this journal and the logs; `docs/reference/` (the founder's bundle as delivered), `docs/plans/`, `docs/design/`, `docs/spikes/`, `docs/policy/`, `docs/runbooks/` | shared, by `docs/MILESTONES.md`, "Lanes" |
| The `evidence` branch | An orphan branch, never merged: screenshots, contact sheets, Expo Go links, gate reports, test logs | the workflows and the lanes |

The full table is in `docs/TECH-DESIGN.md` section 3.

### 0.4 The documents and what each decides

| Document | What it decides | Read it |
|---|---|---|
| `CLAUDE.md` | How Claude Code works here: what matters most, the rules easiest to break, the build loop, git and this journal | first, every session |
| `docs/mon-bro-build-spec-v1.md`, the build spec | Product behaviour: identity and geography, requests and offers, Le Prix du Jour, buying plans and pickup zones, stock, campaigns, checkout, the close, amounts and refunds, reservations and pickup, the partner, the journal, disputes, Espace Pro, Studio, notifications and public pages, the data model, the API, jobs, access control, performance, milestones, and the tests A01 to A14, P01 to P07 and F01 to F16. Cited as "spec §12" | before any slice |
| `docs/mon-bro-uiux-spec-v1.md`, the UI/UX spec | The 72 screen families, navigation, components, copy and status rules, accessibility, and the prototype scenarios (UX01 to UX13). Cited as "ux §11", "B16" or "ux p19" | before any screen |
| `docs/mon-bro-brand-guide-v1.md` | The brand: logo, tokens, type, voice and the asset folders, with the files in `design/reference/brand/`. Cited as "brand p3" | before any screen or asset |
| `docs/reference/` | The founder's bundle as delivered, with its manifest; the PDFs are the canonical editions | when a source needs checking |
| `docs/INVARIANTS.md` | Rules T1 to T63. They beat everything except a direct instruction from the founder | before any slice |
| `docs/TECH-DESIGN.md` | The stack, building and seeing the app without a Mac, the repository, the apps, the API, the data, environments, testing, CI, accounts and the security checklist | while building |
| `docs/MILESTONES.md` | Stages 0 to 8, mapped to the spec's milestones; the lanes; the gates and the pilot | at the start of each stage |
| `docs/GITHUB.md` | How a PR reaches `main`: the loop, the independent review, workflow files, GitHub from a cloud session | before opening a PR |
| `docs/DESIGN-HANDOFF.md` | How designs are asked for and turned into files; the handoffs so far, recorded in `docs/design/` | before any screen |
| `design/reference/INVENTORY.md` | Every screen state with its render, its final frame and its status, and the known differences | before any screen |
| `docs/DECISIONS.md`, `docs/QUESTIONS.md` | The ADRs; the founder's open decisions, each with the default in force | when a choice is questioned, or the sources are silent |
| `docs/LIMITATIONS.md` | Every platform limit met, with its evidence and workaround, starting with Tadayo's and Yuvli's | when something can't be done as planned |
| `docs/PROGRESS.md`, `docs/GATES.md` | The short view per lane; the founder's gate answers | at session start; at gates |
| `docs/plans/`, `docs/spikes/`, `docs/design/`, `docs/policy/`, `docs/runbooks/` | Stage plans, spike reports, handoff briefs and checks, policy pages and incident playbooks, written as the work goes | when their stage comes |

How the sources rank (ADR-017): a later explicit founder decision wins; the build spec governs behaviour; the UI/UX spec governs screens, copy and accessibility where it agrees with the build spec; the brand guide governs the brand; a spec's text beats its renders.

### 0.5 Who does what

- **The founder** approves every gate and every PR, from his iPhone, in the thread that reported it. He answers the open questions, drives Claude Design, creates the accounts, adds the keys, and runs the field work: zones, branches, the catalog, the payment partner and counsel (spec §34, milestone 0).
- **Claude Code** builds in three lanes, api, app and web, each in its own thread. The api thread starts alone; the web thread joins once the contract is on `main`, and the app thread once the `app` workflow is green (ADR-014; `docs/MILESTONES.md`, "Lanes").
- **The coordinator,** the Claude in the project's chat, starts each thread once the founder agrees, reserves FQ and ADR numbers, and passes messages between the threads. Its messages are never the founder's approval.
- **Claude Design** draws the component sheet and the final frames, from the founder's brand and the app lane's handoffs, through the founder (`docs/DESIGN-HANDOFF.md`).
- **Independent reviewers:** a fresh subagent that hasn't seen the work reviews every PR before the founder sees it. Privacy and security, money and concurrency, and screens each get their own reviewer when a change touches them (ADR-002; `docs/GITHUB.md`).

How work reaches `main`: a slice on its own branch, with its tests written first → `ci` green → a PR written from `.github/pull_request_template.md` → the independent review → every finding fixed or answered → the founder's approval in its thread → Claude Code squash-merges it at the approved head (ADR-013). CI configuration changes only in a PR of its own (T58).

Stages and gates (`docs/MILESTONES.md`; ADR-019):
- Stage 0 → Gate 0: foundations and spikes;
- Stages 1 and 2 → Gate A: geography, accounts, branches and catalog; Trouve-moi ça, reservation and pickup;
- Stages 3 and 4 → Gate B: Le Prix du Jour; money infrastructure with the simulated partner;
- Stages 5, 6 and 7 → Gate C: store apps, push and links; Plans d'offre; Plans d'achat and sharing;
- Stage 8 → Gate D: operations, privacy and readiness;
- Gate E: the controlled pilot, only with a contracted partner.

### 0.6 The rules that matter most

The full list is `docs/INVARIANTS.md`. These are the ones a mistake breaks first:
- **Private means private.** A budget, a phone number, a private offer or answer, a pickup code, a document or a buying plan's members reach only the people the spec names. One authorization module and per-audience whitelists hold this, proved by the privacy matrix and the leak scanner (T6 to T16).
- **Only partner evidence confirms money,** in whole F CFA, with one place per buyer and one immutable close per campaign (T32 to T41).
- **Stock moves only through the ledger,** in one lock order; the last unit and the last seat go to one buyer (T22 to T25).
- **The server's clock decides,** read after the locks; a retail price lasts 24 hours at read time (T1, T2, T54).
- **Price types never mix:** private, retail and campaign prices stay apart; provisional, maximum and final are labelled (T28).
- **Interest is not money:** a buying plan moves no money and no stock (T29).
- **No real money without a contracted partner** (T44).
- **Supabase stays closed:** the clients use it only to put their own pending upload at the signed upload URL (T15).
- **Claude Design designs; Claude Code never does,** and no stock or generated imagery enters the product (T50).
- **Checks only get stronger,** and CI configuration changes alone (T58).

### 0.7 Decisions in force

- **ADRs** (`docs/DECISIONS.md`):
    - ADR-001: the spec's stack, Expo React Native, Next.js, Fastify and PostgreSQL.
    - ADR-002: no outside code reviewer.
    - ADR-003: Fly.io and Supabase, in Paris.
    - ADR-004: `dev` and `prod` only until the public launch.
    - ADR-005: plain SQL and generated contracts.
    - ADR-006: design from the founder's brand and Claude Design's frames.
    - ADR-007: Expo Go for previews, then store builds from Stage 5.
    - ADR-008: identity in the API, with phone codes through an SMS adapter.
    - ADR-009: a simulated partner until one is contracted.
    - ADR-010: private files through short-lived URLs, public photos as derivatives.
    - ADR-011: a clock that only `dev` can move.
    - ADR-012: Supabase's own data API stays closed.
    - ADR-013: the founder approves each PR, and Claude Code merges it.
    - ADR-014: three lanes and a coordinator, from inside Stage 0.
    - ADR-015: plans and design records live in the repository.
    - ADR-016: `dev` holds synthetic data and the founder's test accounts.
    - ADR-017: how the sources rank.
    - ADR-018: Tadayo as a read-only reference.
    - ADR-019: nine stages, mapped to the spec's milestones.
    - ADR-020: CI runs the bootstrap as a role made like Supabase's `postgres`.
    - ADR-021: the inventory is kept current, and `design/reference/` changes only in set ways.
    - ADR-022: first-party analytics, logs and crash counts.
    - ADR-023: Postgres search for the pilot.
    - ADR-024: the worker as a process group of the API's image.
    - ADR-025: Studio and the public site as two Next.js apps.
    - ADR-026: screens seen through Android's emulator and Maestro.
    - ADR-027: `com.monbro.app` as the bundle id and the Android package (6 December 2026).
    - ADR-028: string files: where system copy lives, its audiences and its status keys (7 December 2026).
    - ADR-029: the workspace's tools (7 December 2026).
    - ADR-030: the product names always capitalised, FQ27's answer (7 December 2026).
    - ADR-031: contract operations as TypeBox data in `packages/contracts` (7 December 2026).
    - ADR-034: the `app` workflow's wider triggers, its stricter first job, and its screenshots' build's second try from Google's copy of Maven Central (8 December 2026, approved with PR #19).
    - ADR-035: `dev`'s database secrets as the session pooler's admin URL and `monbro_app`'s password, the API's URL built by `ops` and kept in Fly's secrets; a Fly organization token only until `ops` has made the apps. `docs/TECH-DESIGN.md` section 11's Supabase and Fly rows say so (8 December 2026, approved with PR #20).
- **The founder's answers:** on 2 December 2026, FQ1, the spec's stack; FQ2, Fly.io and Supabase in Paris; FQ3, his brand V1 bundle; FQ4, three lanes; FQ5, Expo Go for previews. FQ6, Claude Design designs, is his standing rule. He also reported that his uploaded iOS builds never reach TestFlight (FQ26). On 6 December 2026 he answered FQ16: `com.monbro.app` is the bundle id and the Android package (ADR-027). On 7 December 2026 he answered FQ27: "Plan d’achat", "Plan d’offre" and "Prix du Jour" are always capitalised (ADR-030).
- **Defaults in force until he answers** (`docs/QUESTIONS.md`: FQ7 to FQ15 and FQ17 to FQ26). The ones that shape the build most:
    - "paiements confirmés" on every Plan d'offre (FQ7);
    - Studio's menu from ux §01 (FQ8), and sunshine only for Plans d'offre and provisional prices (FQ9);
    - no paid Pro in the pilot (FQ10);
    - no SMS provider, push provider, crash SDK or AI extraction until approved (FQ11 to FQ14);
    - Fly's hosts until a domain exists (FQ15);
    - light only (FQ18), and the missing-photo state instead of product photographs in fixtures (FQ19);
    - the simulated partner until a contract (FQ21), and no `prod` data or pilot before counsel's review (FQ22).

### 0.8 Where the build departs from its sources

Each departure has a reason and a record. This list is meant to be complete: anything else that departs from the sources is a finding.
- **The renders' known differences:** where a render breaks a rule, the build follows the rule (ADR-017), as `design/reference/INVENTORY.md`, "Known differences", lists them (KD1 to KD15). Handoff 0 redraws the key screens corrected.
- **Push, links and store builds come in Stage 5,** after the founder's Expo Go stages, so Stages 0 to 4 rely on the in-app history alone (ADR-007; FQ5). TestFlight waits for FQ26.
- **Money runs on the simulated partner** until a partner is contracted, with paid joins off everywhere but `dev`, as spec §34 allows (ADR-009; T44).
- **No paid Pro in the pilot,** where spec §35 proposes a trial (FQ10).
- **The defaults where the sources disagree:** the count's words (FQ7), Studio's menu (FQ8) and the use of sunshine (FQ9).
- **Share images in Source Sans 3,** where the templates name Open Sans for their live text (KD13).
- **Light only** (FQ18), where the specs are silent.
- **The product names always capitalised,** "Créer un Plan d’offre" and "Confirmer mes Prix du Jour", where the UI/UX spec's strings, eleven of its renders (KD15), the build spec (§3, §18) and T53 write them in lower case mid-sentence: the founder's answer to FQ27 (ADR-030).
- **Studio's code cells show the digits, not F46's dots,** and the wrong-code line adds the tries left before the lock: D5, settled by the web lane for the founder to overrule (`docs/plans/stage-0-web-studio-frames.md`). That plan also lists F46's and F47's smaller differences, and what F47 shows that Stage 0's contract doesn't give.
- **Handoffs 0 and 1 entered through one design PR** (`app/st0-handoff-0`), where ADR-021 and `docs/DESIGN-HANDOFF.md` give each delivery a design PR of its own: both arrived before either reached `main`, and both rewrite `design/reference/INVENTORY.md`, so two PRs would conflict with each other. For the founder to accept in that PR.
- **The final frames are full-length,** where `docs/DESIGN-HANDOFF.md`'s naming rule expects 780 × 1688 pixels: each frame shows its whole scroll (handoff 0's D5), and the `app` workflow's contact sheets scale them to 390 points wide.
- **The mock's fixtures add a seventh branch,** Boutique Awa · Pissy (the M17 render's), as Maison Awa's second, to show branch scope (T20), where `docs/MILESTONES.md` names six; its merchant staff have no names, since the specs name no one but Ben and Debby (`packages/contracts/src/fixtures/world.ts`).

The screen-by-screen list is `design/reference/INVENTORY.md`, "Known differences".

---

## 1. State of the project

### 1.1 Shared (the api lane keeps this block)

**Updated:** 2026-12-08 04:50 UTC, api/st0-ops-probe

- **Stage:** Stage 0. Slices 1 (PR #1), 1b (the plan, PR #2), 2 (`ci`, PR #3), 3 (the workspace, the design tokens and the copy lint, PR #4), FQ27's answer (PR #5), 4 (the contract and its mock, PR #6), the api lane's formatter for the web lane (PR #7), Studio's sign-in in the contract (PR #9) and 5 (the schema, the time and authorization modules, the API's first route and the privacy matrix, PR #10) merged, and the web lane's slices 9 (PR #8) and 10 (the `web` workflow, PR #12), Studio from handoff 1's F46 and F47 (PR #11) `docs/TECH-DESIGN.md`'s web row with ADR-032 (PR #13) and Studio's sealed cookies with ADR-033 (PR #14; section 1.4), slice 6, the phone sign-in (PR #15), and slice 7, the `app` and `app-preview` workflows (PR #16, which ended the coordinator's freeze of 2026-12-07 20:04 UTC). slice 8a, the API's image (PR #17), and ADR-034 with `docs/TECH-DESIGN.md` section 10's `app` row (PR #19), and slice 8b's first PR, the pooler's pinned TLS and the `ops` scripts with ADR-035 (PR #20), and its second, the `ops` workflow (PR #21, which ended the coordinator's freeze of 2026-12-08 03:36 UTC). `ops` has run on `dev` (Environments, below); slice 8b's third PR, the probe's reading of the Data API off, is on `api/st0-ops-probe` (section 1.2). Next gate: Gate 0 (`docs/MILESTONES.md`).
- **Lanes:** the api thread since 2026-12-06, the one session until the web thread started on 2026-12-07, after PR #6 merged (its slice 9 merged as PR #8; it keeps section 1.4). The app thread started on 2026-12-08 at 00:49 UTC, after slice 7 merged (ADR-014); it keeps section 1.3. From then on the api lane writes its own work in section 1.2 and the log's section 3.2, and keeps this block.
- **PRs:** PR #1 merged 2026-12-06 23:23 UTC (`a97a346`); PR #2 merged 2026-12-06 23:52 UTC (`a961fe6`); PR #3 merged 2026-12-07 00:21 UTC (`f1a4c4e`); PR #4 merged 2026-12-07 01:07 UTC (`1907ee1`); PR #5 merged 2026-12-07 03:21 UTC (`31c07eb`), PR #6 merged 2026-12-07 12:26 UTC (`f21a3b6`), PR #7 merged 2026-12-07 14:42 UTC (`3b01de9`), PR #9 merged 2026-12-07 15:33 UTC (`ae54939`), PR #10 merged 2026-12-07 17:34 UTC (`b0702a3`), PR #15 merged 2026-12-07 19:55 UTC (`46f10a2`), PR #16 merged 2026-12-08 00:46 UTC (`c99c498`), PR #17 merged 2026-12-08 01:58 UTC (`eb4d2ba`), PR #19 merged 2026-12-08 02:14 UTC (`05a0585`), PR #20 merged 2026-12-08 03:32 UTC (`a0f3bc7`), PR #21 merged 2026-12-08 04:02 UTC (`07bd9b7`), each approved by the founder in the api thread at the merged head; the web lane's PR #8 merged 2026-12-07 14:53 UTC (`72675a1`), PR #11 at 16:53 UTC (`d4858d3`), PR #12 at 17:52 UTC (`b223a6e`), PR #13 at 18:17 UTC (`b4f9e74`) and PR #14 at 19:00 UTC (`aee51b0`), approved in the web thread. The app lane's PR #18 merged 2026-12-08 01:43 UTC (`be482d2`).
- **`main`:** `f7b51ed` (the zip), `a97a346` (PR #1), `a961fe6` (PR #2), `f1a4c4e` (PR #3), `1907ee1` (PR #4), `31c07eb` (PR #5), `f21a3b6` (PR #6), `3b01de9` (PR #7), `72675a1` (PR #8), `ae54939` (PR #9), `d4858d3` (PR #11), `b0702a3` (PR #10), `b223a6e` (PR #12), `b4f9e74` (PR #13), `aee51b0` (PR #14), `46f10a2` (PR #15), `c99c498` (PR #16), `be482d2` (PR #18), `eb4d2ba` (PR #17), `05a0585` (PR #19), `a0f3bc7` (PR #20), `07bd9b7` (PR #21). The repository is public.
- **`main`'s protection:** the ruleset "main" (id 28895005) on the default branch: `gh api repos/beurni2/Mon-bro/rules/branches/main` lists `deletion`, `non_fast_forward`, `pull_request` (0 approvals) and, since 2026-12-07 00:27 UTC, `required_status_checks` with `ci` from GitHub Actions (integration 15368, "up to date" off). So no PR merges with `ci` red. Its `require_extra_approval_for_unattributed_changes` blocked none of PR #2's to PR #5's REST merges (`docs/LIMITATIONS.md`).
- **The `evidence` branch:** made on 2026-12-06 as an orphan holding only `README.md` (`3decbde`). Since PR #12, each `web` run adds `<branch>/<short-sha>/web/` (the first on `main`: `main/b223a6e/web/`).
- **Environments:** the founder made the Supabase project `monbro-dev` on 2026-12-07 (in the api thread at 15:44 UTC) and confirmed at 15:48 UTC: Paris, the data API off, and `select version()` answering PostgreSQL 17.12 (`ci`'s service is 17.11: the same major, `docs/LIMITATIONS.md`). The same answer said the GitHub environment `dev` was limited to `main`, but it didn't exist then: the founder made it at 19:09 UTC, limited to `main`, with no secrets yet (through the setup thread; this corrects the 15:48 note and slice 5's log entry). Sessions can't read environments (`gh api repos/beurni2/Mon-bro/environments` answers 403), so their rules rest on the founder's answers, checked again by the first job that uses each. Also made on 2026-12-07, through the setup thread: the founder's Expo account, and the GitHub environment `preview` (no branch rule) holding `EXPO_TOKEN` (a personal token, "Mon Bro CI"), for slice 7; the explicit App ID "Mon Bro" (`com.monbro.app`), the App Store Connect record "Mon Bro" (iOS, French, SKU `monbro`), and a team API key "Mon Bro CI" (Admin), held with `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8` in the GitHub environment `release` (no branch rule), for the app lane's slice 10. On 2026-12-08 at 02:56 UTC, through the setup thread, the founder added slice 8b's steps 1 to 6 to the environment `dev`: `DEV_DATABASE_ADMIN_URL`, `DEV_DATABASE_APP_PASSWORD`, `SUPABASE_PROJECT_REF`, `SUPABASE_ACCESS_TOKEN` (scoped to `monbro-dev`, "Data API config: Read only", a year), `SUPABASE_PUBLISHABLE_KEY` and `DEV_TEST_CODES`, whose first number `ops staff` makes admin (`docs/plans/stage-0-ops.md` section 4). The founder gave `monbro-dev`'s project reference in the api thread (2026-12-08 03:33 UTC); `tools/ci/ops_steps.py` pins it (`DEV_PROJECT_REF`). Fly, through the setup thread: the founder's organization token `FLY_API_TOKEN_ORG` in `dev` at 04:11 UTC (step 7); `ops fly-apps` made `monbro-api-dev`, `monbro-site-dev` and `monbro-studio-dev` in the organization `mon-bro`, with no Machine, at 04:12 UTC; at 04:22 UTC the founder put each app's deploy token in `dev` (`FLY_API_TOKEN_API`, `_SITE`, `_STUDIO`) and deleted the organization token in Fly and `FLY_API_TOKEN_ORG` in GitHub (step 8). Then `ops` on `main`, one script at a time: `monbro-dev` bootstrapped (`monbro_app` logs in through the session pooler under the pinned root), migrated (0001 to 0004), its dev clock made, no seed yet; staged for slice 8c's first deploys: `DATABASE_URL`, `SESSION_KEY`, `TOTP_KEY` and `DEV_TEST_CODES` on `monbro-api-dev`, `MONBRO_STUDIO_COOKIE_KEY` on `monbro-studio-dev`; the first test number's account made and granted admin, its second factor not yet enrolled; the Supabase probe's REST and GraphQL doors answered 503, the Data API off (PostgREST's no-cache answer, `PGRST002`, by Supabase's documents and a local reproduction; the probe printed no code), which slice 8b's third PR reads as closed when the probe's other layers pass (section 1.2; run ids in `docs/plans/stage-0-ops.md` section 7). No Machine runs yet. `prod` at Gate D.
- **The domain:** none yet (FQ15). The contract lists `dev` at Fly's own hostname, `https://monbro-api-dev.fly.dev`.
- **Builds:** the EAS project `0c8f1bd7-f51e-4fc9-89b1-7199dea92776`, made under the founder's Expo account by slice 7's `app-preview` (`eas init`); no App Store Connect upload yet; the App Store Connect record exists (above). The bundle id is `com.monbro.app` (FQ16, ADR-027), registered as an explicit App ID. Expo SDK 58: the founder's App Store Expo Go is 58.0.8; Google Play's listing can't be read from the session (`docs/plans/stage-0-workspace.md`). His uploaded builds don't reach TestFlight (FQ26).
- **`ci` on `main`:** green at `3b01de9` (PR #7, run 47845089206), at `72675a1` (PR #8, run 47847389468) at `ae54939` (PR #9, run 47855557504) at `d4858d3` (PR #11, run 47872088492), at `b0702a3` (PR #10, run 47880475807), at `b223a6e` (PR #12, run 47883939023, with `web` run 47883939132) at `b4f9e74` (PR #13, run 47888877555) at `aee51b0` (PR #14, run 47897346880, with `web` run 47897347058) at `46f10a2` (PR #15, run 47905339427, with `web` run 47905339288) at `c99c498` (PR #16, run 47956684336, with `web` run 47956684314 and `app` run 47956684340, whose gate skips the rest: no app on `main` yet), at `be482d2` (PR #18, run 47965003059, with `app` run 47965003067) at `eb4d2ba` (PR #17, run 47966942521, whose `web` step builds and checks the API's image) at `05a0585` (PR #19, run 47969197209) at `a0f3bc7` (PR #20, run 47979566642, with `web` run 47979566519 and `app` run 47979566564) and at `07bd9b7` (PR #21, run 47983449281). The workspace steps (`install`, `lint`, `typecheck`, `format`, `copy-lint`, `unit`, `audit`) run for real and the other target-gated steps pass empty. The `openapi` step runs `openapi:check` for real since PR #6, and the database steps (`db-check`, `db-bootstrap`, `db-tests`, `privacy`) since PR #10.

**What exists and works (verified).** On `main`: the starter pack (PR #1), the Stage 0 plan (PR #2), `ci` with `tools/ci/ci_steps.py`, `ci_config_guard.py`, `toolchain.py` and their tests (PR #3), the pnpm workspace (ADR-029), `packages/design-tokens` and the copy lint in `packages/domain/src/copy/` (ADR-028; PR #4), and the capitalised product names in the copy lint (ADR-030; PR #5), and `packages/contracts` (ADR-031; PR #6): 52 operations (Stage 0's identity and Studio overview; Stage 1's geography, Espace Pro, uploads, catalog, stock, and Studio's queues and change histories, each Studio operation naming its roles), 134 named schemas, `openapi.json` written by `openapi:write` and checked by `openapi:check`, the errors' messages in `strings/shared.errors.json`, the specs' fixtures, 385 contract tests and 31 tests against the running Prism mock; and `packages/domain/src/format/` (PR #7), the French formatter for amounts and dates (`@monbro/domain/format`, FQ29); and the web lane's `apps/site` and `apps/studio` shells, with Studio's sign-in against the mock (PR #8; section 1.4); and Studio's sign-in rules in the contract (PR #9); and slice 5 (PR #10): the database's bootstrap, migration runner and migrations 0001 to 0003, the time module and its dev clock, the authorization module and projections, the API with its health check, and the privacy matrix and leak scanner (section 1.2); and slice 6 (PR #15): the phone sign-in, sessions, Studio's second factor, `GET` and `PATCH /v1/me`, the Studio overview and the staff-grant script (section 1.2).

**In progress.** Slice 8b's third PR on `api/st0-ops-probe`: the probe takes PostgREST's 503 `PGRST002` (the Data API off) as closed when every check before the doors passed, and `ops`'s runs on `dev` recorded (section 1.2). Handoffs 0 and 1 are in the repository since the app lane's PR #18 (section 1.3).

**Next, in order:**
1. **Slice 8b** (section 1.2, `docs/plans/stage-0-ops.md`): PR 1 (PR #20) and PR 2 (PR #21) merged, the founder's Fly tokens in, `ops` run on `dev` up to the probe; PR 3 on `api/st0-ops-probe`, then `ops supabase-probe` again on `main`; then slice 8c. Each new workspace folder is added to `pnpm-workspace.yaml` by the slice that makes it (slice 8b adds `tools/ops`).
2. **Require every target** (slice 10b in the plan). Once both slice 9 PRs (`app/st0-shell`, `web/st0-shells`) have merged, the api lane sets `REQUIRE_TARGETS = True` in `tools/ci/ci_steps.py`, with `UsageTest`'s `test_targets_are_not_required_until_every_one_has_arrived` turned to assert it, in a CI-configuration PR of its own (`api/st0-require-targets`, under a freeze). Done when `ci` is green on `main` with it True, before Gate 0; Gate 0's evidence quotes the line.
3. **Check the hook** in the first session started after PR #1's merge (2026-12-06 23:23 UTC): a `git commit` without `docs/JOURNAL.md` staged is refused, and CodeRabbit's skills no longer appear. Record both in `docs/LIMITATIONS.md`. (This session started before that merge.)

**Blocked or waiting for the founder:**
- Nothing on the handoffs: handoff 0's and handoff 1's exports both came back on 2026-12-07 and passed the api thread's checks; the app lane brings both into `design/reference/` through one design PR, `app/st0-handoff-0`, with their checks in `docs/design/handoff-0/check.md` and `docs/design/handoff-1/check.md` (section 1.3). The founder chose in the api thread, at 12:34 UTC on 2026-12-07, to send handoff 1 at once, in the same Claude Design project, instead of waiting for handoff 0's sheet on `main` as the plan's section 6 says.
- The accounts and keys, each before the slice that needs it (plan, section 5, items 3 to 6): slice 8b's eight steps, Supabase `dev`'s secrets and Fly's tokens, are all done (Environments, above). Expo and `EXPO_TOKEN` (slice 7, in use), and the App ID, the app record and the App Store Connect key (slice 10), are done (Environments, above).
- The open questions in `docs/QUESTIONS.md` (FQ7 to FQ15, FQ17 to FQ26, FQ29, and FQ30 from the app lane's design PR; FQ28 arrives with the web lane's PR #8); their defaults apply until he answers. Handoff 0's answers support FQ7's, FQ8's and FQ9's defaults.

**How to run and check everything.**
- Node 26: `export NVM_DIR=/opt/nvm; . /opt/nvm/nvm.sh && nvm install 26 && nvm use 26` in each call (the image's default `node` is 22). pnpm: `corepack enable && corepack prepare pnpm@12.26.0 --activate`, then `pnpm install`.
- The workspace's checks: `pnpm lint`, `pnpm typecheck`, `pnpm format:check` (`pnpm format` rewrites), `pnpm lint:copy`, and `pnpm -r run test`. The design tokens: `pnpm --filter @monbro/design-tokens tokens:generate`, then commit `packages/design-tokens/generated/`.
- The contract: `pnpm --filter @monbro/contracts openapi:write` after changing `packages/contracts/src`, then commit `openapi.json`; `pnpm -r run openapi:check` is `ci`'s `openapi` step. The mock: `pnpm --filter @monbro/contracts mock` serves it on `http://127.0.0.1:4010`; send `Authorization: Bearer <anything>` on non-public calls, `Prefer: example=<name>` for another fixture, `Prefer: code=<status>, example=<CODE>` for an error.
- `ci`'s steps, one at a time: `python3 tools/ci/ci_steps.py <step>` (the steps are listed by `python3 tools/ci/ci_steps.py`). Their tests: `python3 tools/ci/ci_steps_test.py`; every CI tool's tests: `python3 tools/ci/ci_steps.py tools-tests`.
- The database tests as `ci` runs them, against Docker's Postgres 17.11, `ci`'s image: `sudo dockerd >/tmp/dockerd.log 2>&1 &`, then `docker run -d --name mbpg -p 5432:5432 -e POSTGRES_USER=supabase_admin -e POSTGRES_PASSWORD=postgres postgres:17.11`; then, with `DATABASE_URL=postgresql://monbro_app:monbro-app-ci-only@localhost:5432/postgres` and `DATABASE_ADMIN_URL=postgresql://supabase_admin:postgres@localhost:5432/postgres` (`ci`'s throwaway values, not secrets), `python3 tools/ci/ci_steps.py db-check`, `db-bootstrap`, `db-tests` (`pnpm --filter @monbro/tests test:db`) and `privacy` (`test:privacy`). A changed migration needs a fresh container: the ledger refuses an applied file that changed. Migration 0001 revokes from Supabase's roles `anon`, `authenticated` and `service_role`, so they must exist: on `ci`'s plain Postgres, `db-bootstrap` makes them first (`tools/ci/ci_steps.py` `SUPABASE_SQL`). The API connects only to a database on the loopback, or to Supabase's session pooler in Paris as `monbro_app.<project ref>` with TLS pinned to Supabase's root (slice 8b, `services/api/src/db/tls.ts`), from a URL with no query string (`services/api/src/db/connection.ts` `databaseTarget`).
- Or a local Postgres made like `ci`'s (the session has 16; `ci` runs 17): `sudo -u postgres /usr/lib/postgresql/16/bin/initdb -D /var/lib/postgresql/ci/data --username=supabase_admin --pwfile=<file holding "postgres"> --auth=scram-sha-256`, then `pg_ctl -D … -o '-p 5432 -k /tmp' start` as `postgres`; `CI_STEPS_LIVE_POSTGRES=1 python3 tools/ci/ci_steps_test.py SupabaseSqlLiveTest` then runs the live tests. `db-check` fails there by design (16, not 17).
- The sign-in's tests are in `test:db` (`tests/src/identity/`, through the API with the fake clock and a recording SMS adapter, `kit.ts`). The staff-grant script: `MONBRO_ENV=dev DATABASE_URL=… pnpm --filter @monbro/api ops:staff grant|revoke|reset-second-factor|unlock +226XXXXXXXX [admin|support|finance]` (`services/api/src/ops/staff.ts`); it prints the number by its last two digits only. The API's process needs `SESSION_KEY` and `TOTP_KEY` (32 random bytes in base64url each) and, on `dev`, may take `DEV_TEST_CODES` (`services/api/src/auth/config.ts`); `prod` refuses to start until FQ11.
- Docker: `sudo dockerd >/tmp/dockerd.log 2>&1 &`; Docker Hub may answer 429 (`docs/LIMITATIONS.md`).
- The API's image (slice 8a): `pnpm --filter @monbro/api build` builds `infra/api/Dockerfile` from the root and checks it (`services/api/scripts/image.ts`; `ci`'s `web` step runs it); `node services/api/scripts/image.ts check <tag>` checks a built one. In the session, the build's `deps` stage needs the proxy's certificate: build a copy as `docs/LIMITATIONS.md` (2026-12-08) says, then check it. So from slice 8a `ci`'s `web` step (`python3 tools/ci/ci_steps.py web`, which runs `pnpm -r run build`) needs Docker's daemon, and in the session fails at the image's plain build; `pnpm --filter '!@monbro/api' -r run build` builds the rest without it. GitHub's runner has Docker, and the ratchet keeps `(web, @monbro/api, build)` from leaving `ci`. To run it: `docker run --network host -e MONBRO_ENV=dev -e PORT=8099 -e DATABASE_URL=… -e SESSION_KEY=… -e TOTP_KEY=… -e DEV_TEST_CODES=… <tag>` against a database bootstrapped, migrated and given `db/dev/dev_clock.sql` (as `monbro_app`).
- `main`'s protection: `gh api repos/beurni2/Mon-bro/rules/branches/main`.
- Workflow linters: `python3 -m venv /tmp/lintenv && /tmp/lintenv/bin/pip install actionlint-py zizmor yamllint`, then `actionlint`, `yamllint -c .yamllint.yaml` and `zizmor --offline` on the workflow file.
- The journal: `python3 tools/ci/journal_check.py --all`, and `--branch` on a branch.
- The bundle: `(cd docs/reference/v1-handoff && sha256sum -c --ignore-missing ../MANIFEST-v1-handoff.sha256)`.
- The web apps: `pnpm --filter @monbro/site build` and `pnpm --filter @monbro/studio build`; `pnpm --filter @monbro/studio test` (Vitest); `pnpm --filter @monbro/studio test:smoke` (builds if needed, then Playwright against `next start`, its own Prism mock on port 4110 and the test-only front on 4111 that records the tokens Studio sends, `apps/studio/e2e/api-front.ts`; the site's the same without a mock); screenshots land in `apps/<app>/screens/`. `python3 tools/ci/ci_steps.py web` and `web-smoke` run both apps as `ci` does. To use Studio by hand: `pnpm --filter @monbro/contracts mock`, then `pnpm --filter @monbro/studio dev` and open `http://localhost:3200`: with the mock's default answers the SMS step signs out a non-staff account, so set the `mb_mock` cookie (`{"verifySignInCode":"example=second_factor"}`) with `MONBRO_MOCK=1` (`apps/studio/src/config.ts`).
- The `web` workflow (`.github/workflows/web.yml`, PR #12): on a push that changes `apps/site/`, `apps/studio/`, `packages/`, the workspace's root files or the workflow's own scripts, its read-only job runs the smoke tests of the apps the branch touched since it left `main` (on `main`, those the push touched) and makes contact sheets; its second job checks them, writes a README and puts them under `<branch>/<short-sha>/web/` on `evidence`. Branches only; by hand (`workflow_dispatch`) only once it is on `main`. In the session, with ImageMagick: `GITHUB_SERVER_URL=https://github.com GITHUB_REPOSITORY=beurni2/Mon-bro GITHUB_REF_TYPE=branch GITHUB_REF_NAME=$(git branch --show-current) GITHUB_EVENT_NAME=workflow_dispatch GITHUB_SHA=$(git rev-parse HEAD) python3 tools/ci/web_evidence.py shoot --out /tmp/webshots`; its tests are `python3 tools/ci/web_evidence_test.py`.
- The `app` and `app-preview` workflows (PR #16): section 0.2's "Building without a Mac" row and `docs/TECH-DESIGN.md` section 10's `app` row, rewritten on this branch with ADR-034 (PR #19), which records slice 7's departures.
- The `ops` scripts (slice 8b): `node tools/ops/src/main.ts <script> [--option value]`, which lists the nine scripts when none is named (`tools/ops/src/run.ts`). They act only on the Supabase project `SUPABASE_PROJECT_REF` names, which GitHub's environment `dev` holds, and on `dev`'s three Fly apps, and read their secrets from the environment by the names in `docs/plans/stage-0-ops.md` section 2 (`DATABASE_ADMIN_URL`, `DATABASE_APP_PASSWORD`, `SUPABASE_PROJECT_REF`, `FLY_API_TOKEN_ORG`, `_API`, `_STUDIO`, …), so in the session they only refuse; the `ops` workflow runs them (`.github/workflows/ops.yml`, slice 8b's PR 2: Actions → ops → Run workflow, from `main`, with the script and its options; one job per script in the environment `dev`, holding only that script's secrets; `tools/ci/ops_steps.py` checks the run is `main`'s and the project `monbro-dev`'s, installs flyctl 0.5.28 by its checksum, and starts the script). From a session: `gh api -X POST repos/beurni2/Mon-bro/actions/workflows/445018090/dispatches -f ref=main -f 'inputs[script]=<script>'`, with `-f 'inputs[<option>]=<value>'` for its options (`org`, `to`, `command`, `number`, `role`), one script at a time, each once the run before it has finished (a newer waiting run cancels the one before it); its lines are in the job's log (`gh api repos/beurni2/Mon-bro/actions/jobs/<job>/logs`). Its tests: `python3 tools/ci/ops_steps_test.py`. Their tests: `pnpm --filter @monbro/ops test` (against fakes of `flyctl` and Supabase), and `tests/src/db/ops.test.ts` in `test:db`.
- To be written in Stage 0: the app's Jest tests, bundles and Expo Go check; how to read the evidence branch.

**Known limits and risks.** See `docs/LIMITATIONS.md` and `docs/plans/stage-0.md`, section 4. The ones that shape the work:
- `ci`'s steps pass empty while their targets are absent, until `REQUIRE_TARGETS` is set (slice 10b); the ratchet keeps any target that has reached `main` from disappearing (T58);
- copy written straight into the apps' code escapes the copy lint until slice 9's lint forbids it (ADR-028);
- cloud sessions have no emulator or simulator, so screens come back from the `app` and `web` workflows (`docs/TECH-DESIGN.md` section 2);
- Expo Go has no push and no links, so those wait for Stage 5's store builds (ADR-007), and `eas go` needs the TestFlight the founder can't use yet (FQ26);
- no payment partner is contracted, so no real money can move before one is (FQ21, T44);
- the sign-in's tables check their instants' order (`db/migrations/0004_sign_in.sql`: a code's end after its start, say), which assumes the database clock never steps back: a backward step would fail those writes with a 500, giving nothing away (slice 6).

### 1.2 api lane

**Updated:** 2026-12-08 04:50 UTC, api/st0-ops-probe

- **PRs:**
    - This branch, `api/st0-ops-probe`, from `main` at `07bd9b7`: slice 8b's third PR (no freeze: `tools/ops` and the logs). The probe takes PostgREST's 503 `PGRST002`, its answer with no schema cache, as a closed door at REST and GraphQL when every check before the doors passed (`docs/plans/stage-0-ops.md` section 7), and `ops`'s runs on `dev` are recorded. Pushed at `db565f7`; one fresh review (no high; 2 medium, 4 low), all fixed or answered in `ac60f9d` (plan section 8). Opened as [PR #23](https://github.com/beurni2/Mon-bro/pull/23) at `ac60f9d`; `ci` green on `ac60f9d` (run 47989284111).
    - [PR #21](https://github.com/beurni2/Mon-bro/pull/21) (`api/st0-ops`, from `main` at `a0f3bc7`): slice 8b's second PR, CI configuration only (guard 1): `.github/workflows/ops.yml` and `tools/ci/ops_steps.py` with `ops_steps_test.py`, under the coordinator's freeze (web and app confirmed, 2026-12-08 03:36 UTC); ADR-035 marked approved. GitHub took the workflow file; two fresh reviews (general; privacy and security), no high or medium finding, 7 low, fixed or answered in `03bd7f3`; approved by the founder in the api thread at `e77f78b` (decision card, 2026-12-08 04:02 UTC) and squash-merged at 04:02 UTC (`07bd9b7`); `ci` green on `main` (run 47983449281); the coordinator told (the freeze lifts; the Fly steps go to the setup thread).
    - [PR #20](https://github.com/beurni2/Mon-bro/pull/20) (`api/st0-ops-scripts`, from `main` at `05a0585`): slice 8b's first PR (`docs/plans/stage-0-ops.md`): two fresh reviews (general; privacy and security), no high finding, every finding fixed or answered in `c902190` (plan section 6), with ADR-035; approved by the founder in the api thread at `c902190` (decision card, 2026-12-08 03:31 UTC) and squash-merged at 03:32 UTC (`a0f3bc7`); `ci`, `web` and `app` green on `main` (runs 47979566642, 47979566519, 47979566564); the coordinator told. Slice 8b is two PRs because guard 1 keeps a branch that touches `tools/ci/` or `.github/` to those (T58): this one is the database link to Supabase's session pooler and `tools/ops`; the second, `api/st0-ops`, is the `ops` workflow and `tools/ci/ops_steps.py`, under a freeze the coordinator declares (asked again once this one merges).
    - [PR #19](https://github.com/beurni2/Mon-bro/pull/19) (`api/st0-adr-034`): ADR-034 with `docs/TECH-DESIGN.md` section 10's `app` row and its list of what `ci` runs; approved by the founder in the api thread at `d784beb` (decision card, 2026-12-08 02:14 UTC) and squash-merged at 02:14 UTC (`05a0585`); `ci` green on `main` (run 47969197209); the coordinator told. ADR-034 is marked approved in `docs/DECISIONS.md` and listed in section 0.7 on this branch.
    - [PR #17](https://github.com/beurni2/Mon-bro/pull/17) (`api/st0-image`, `docs/plans/stage-0-image.md`), slice 8a: the API's image, `infra/api/Dockerfile`, its allowlist and a root `.dockerignore` of `*`, built and checked by `services/api`'s `build` script (`scripts/image.ts`) in `ci`'s `web` step; `src/main.ts` renamed `server.ts`. Two fresh reviews fixed or answered in `9a51680`; `main` (PR #18) merged in as `69c0111`; approved by the founder in the api thread at `69c0111` (decision card, 2026-12-08 01:57 UTC) and squash-merged at 01:58 UTC (`eb4d2ba`); `ci` green on `main` (run 47966942521, the image built and checked); the coordinator told.
    - [PR #16](https://github.com/beurni2/Mon-bro/pull/16) (`api/st0-app-ci`), slice 7, the `app` and `app-preview` workflows, proved on `api/st0-app-check` (never merges): two fresh reviews' findings fixed, the launcher dialog and Maven Central's rate limit handled; approved by the founder in the api thread at `eb7df3a` (decision card, 2026-12-08 00:45 UTC) and squash-merged at 00:46 UTC (`c99c498`); `ci`, `web` and `app` green on `main` (runs 47956684336, 47956684314, 47956684340); the coordinator told (the freeze lifts; the app thread can start).
    - [PR #15](https://github.com/beurni2/Mon-bro/pull/15) (`api/st0-identity`), slice 6: two fresh reviews and a check of their fixes; approved by the founder in the api thread at `2a5a086` (decision card, 19:54 UTC) and squash-merged at 19:55 UTC (`46f10a2`); `ci` and `web` green on `main` (runs 47905339427, 47905339288); the coordinator told (`installation_id` required, no per-address limit, the lock's 429 with `Retry-After: 86400`).
    - [PR #10](https://github.com/beurni2/Mon-bro/pull/10) (`api/st0-schema`), slice 5: approved by the founder in the api thread at `19951af` and squash-merged on 2026-12-07 at 17:34 UTC (`b0702a3`); `ci` green on `main` (run 47880475807).
    - [PR #9](https://github.com/beurni2/Mon-bro/pull/9) (Studio's sign-in in the contract) merged at 15:33 UTC (`ae54939`); [PR #7](https://github.com/beurni2/Mon-bro/pull/7) (the formatter) at 14:42 UTC (`3b01de9`). The shared slices before them are in section 1.1.
- **What exists and works (verified):**
    - on `main`: the formatter (PR #7), Studio's sign-in rules in the contract (PR #9), and slice 5 (PR #10, `docs/plans/stage-0-schema.md`): `db/bootstrap.sql` and the migration runner (`services/api/src/db/migrate.ts`), migrations 0001 to 0003, the time module and the dev clock (`services/api/src/time/clock.ts`, `db/dev/dev_clock.sql`), the authorization module (`authz/decide.ts`) and the projections (`authz/projections.ts`), the API with `GET /v1/health` (`app.ts`), and the privacy matrix and leak scanner (`tests/src/privacy/`);
    - slice 6 (PR #15, merged; verified in the session against Docker's Postgres 17.11 and by `ci`):
        - the contract: `installation_id` required in `CodeRequest` and `SecondFactorEnrollmentRequest` (`packages/contracts/src/schemas/identity.ts`; Studio sends it since PR #11);
        - `db/migrations/0004_sign_in.sql`: codes (a new one deletes the number's earlier ones; an ended one forgets its installation), their limits per number and per installation, sessions (with `second_factor_at` for Studio's) and their tokens (a spent refresh token keeps its `successor_seed`), Studio roles, the second factor and its tokens, each with row-level security and no policy (T15);
        - `services/api/src/auth/`: opaque tokens kept as keyed hashes (`tokens.ts`), TOTP (`totp.ts`), sealed secrets (`seal.ts`), the configuration (`config.ts`, refusing short or placeholder keys), `dev`'s SMS adapter (`sms.ts`), the limits (`limits.ts`), the commands (`sign-in.ts`, `sessions.ts`, `second-factor.ts`), the active roles (`roles.ts`) and the routes (`handlers.ts`, with installation ids in lower case); the session check as an `onRequest` hook on every non-public operation, asking `decide` for the kind of session before the body is read (`app.ts` `callerKind`; `decide`'s `app.call` and `session.own`);
        - `GET` and `PATCH /v1/me` (`me.ts`) and `GET /v1/studio/overview` (`studio.ts`), through `decide` and the projections' audiences `self` and `studio`;
        - the staff-grant script `services/api/src/ops/staff.ts` (`pnpm --filter @monbro/api ops:staff`): grant, revoke (now ending the account's Studio sessions), reset-second-factor, unlock;
        - the privacy matrix with real accounts and a fresh session per request, the three Studio roles live, rows for the nine new operations, each sign-in number's code fixed beforehand and planted, the scanner's header allowlist, and handed-out secrets kept out of the logs;
        - a right `studio` code and a second factor's token go on only on `decide`'s `studio.sign_in` (T6); the matrix scans the steps a cell takes before its request, and every RATE_LIMITED's `Retry-After`;
        - tests: `services/api` 60 (Vitest), `test:db` 103 (65 in `tests/src/identity/`), `test:privacy` 33, contracts 424 (unchanged); lint, format and typecheck clean.
    - slice 7 (PR #16, merged): `.github/workflows/app.yml` and `app-preview.yml`, `tools/ci/app_steps.py` (67 tests), `tools/ci/eas-cli/` (EAS CLI 28.2.0's lockfile), `tools/ci/gradle-mirror.init.gradle`; on `api/st0-app-check`, `app` green in every job at `4e51890` (run 47951700708; its folder `evidence:api/st0-app-check/4e51890/app/`) and `app-preview` green (run 47951700662), whose Expo Go link the founder opened (an earlier run's, 2026-12-07 20:52 UTC).
    - slice 8a (PR #17, merged as `eb4d2ba`), verified in the session and by `ci`: `services/api/src/image.test.ts` (15 tests; thirteen planted mutations of the Dockerfile, its allowlists and the build script, each caught), `services/api` 75 tests, `test:db` 103, `test:privacy` 33, lint, format, copy lint and typecheck clean. The image built (from a copy whose `deps` stage trusts the session's proxy, `docs/LIMITATIONS.md`), 382 MB, `linux/amd64`, `node scripts/image.ts check` passes, and eleven images made to break it (root, another entrypoint, another command, a test file, a stray file, a dotfile, a writable file, a secret setting, a dev tool in three places) were each refused. Against Docker's Postgres 17.11, bootstrapped and migrated as `ci` does with the dev clock made: `GET /v1/health` 200 with the database's time, `POST /v1/auth/code` with a test number 202, `docker stop` exit 0 in 0.1 s.
    - slice 8b's first PR (PR #20, merged as `a0f3bc7`; verified in the session and by `ci`):
        - `services/api/src/db/tls.ts`, with `supabase-root-2021.crt` beside it (Supabase Root 2021 CA, SHA-256 `80:70:25:AD:…:CA:FA`, checked with `openssl`; taken from Tadayo at `9e4fda0`): `checkPinnedRoot` refuses anything but that one certificate, `poolerTls()` trusts it alone (`rejectUnauthorized: true`, no `servername` of its own). `connection.ts` `databaseTarget` takes, besides the loopback, only Supabase's session pooler in Paris (`aws-<n>-eu-west-3.pooler.supabase.com`, port 5432, database `postgres`) as `monbro_app.<20-letter ref>` with a password, and `connect` gives it the pinned TLS; the image's stray-file check admits the root by its path (`scripts/image.ts`);
        - `tools/ops` (`@monbro/ops`, a new workspace package): one entry, `node tools/ops/src/main.ts <script>`, and nine scripts (`run.ts`): `fly-apps`, `bootstrap`, `migrate`, `dev-clock`, `seed`, `keys`, `test-codes`, `staff` and `supabase-probe`, each acting only on the project `SUPABASE_PROJECT_REF` names and `dev`'s three Fly apps (`environment.ts`: the admin URL must be `postgres.<SUPABASE_PROJECT_REF>` on the Paris pooler; the app's URL is built, never typed; PR 2 pins `dev`'s project reference); `flyctl` bound to one token and four exact argument lists, secrets on standard input (`fly.ts`); the app's password sent as a SCRAM verifier (`scram.ts`, `bootstrap.ts`); every line through a redactor, a failure never by a driver's message (`output.ts`); the probe's three layers (`supabase-probe.ts`);
        - tests: `services/api` 84 (`tls.test.ts`, `connection.test.ts`, `tls-handshake.test.ts` among them), `tools/ops` 127, `test:db` 122 (`tests/src/db/ops.test.ts` 19), `test:privacy` 33; sixteen planted mutations of `tools/ops`'s guards each caught (`docs/plans/stage-0-ops.md` section 5), and a seventeenth after the review (a bootstrap without its `BEGIN`); lint, format, typecheck clean.
    - slice 8b's second PR (PR #21, merged as `07bd9b7`; verified in the session, by `ci` and by its runs on `main`): `.github/workflows/ops.yml`, by hand only, one job per script, each `if: inputs.script == '<script>'`, in the environment `dev`, `contents: read`, holding only its script's secrets (the founder's `DEV_DATABASE_ADMIN_URL` and `DEV_DATABASE_APP_PASSWORD` given as `DATABASE_ADMIN_URL` and `DATABASE_APP_PASSWORD`), one concurrency group `ops-dev` never cancelled, inputs reaching the steps as variables only; `tools/ci/ops_steps.py`: `check` (the run is `main`'s; the script and its options are ones it takes), `setup-flyctl` (0.5.28, SHA-256 `e3a9b1e0…a443` compared with the release's checksums file), `run` (every variable set; `SUPABASE_PROJECT_REF` must be `DEV_PROJECT_REF`, `monbro-dev`'s, else nothing runs; each option as one `--flag=value` argument); `ops_steps_test.py` 39 tests (the workflow read whole by a strict YAML reader taken from Tadayo and checked against PyYAML; the pin against six other references; an input with shell syntax reaching node as one argument); actionlint, yamllint and zizmor clean.
    - on `dev`, by `ops` on `main` at `07bd9b7`, one script at a time, each job's log read (run ids in `docs/plans/stage-0-ops.md` section 7): a dry run with no Fly token (the check, the install and flyctl's checksum passed on the runner; it stopped at the missing token); `fly-apps` (the three apps in `mon-bro`, no Machine); `bootstrap` (`monbro_app`'s password set, then its login through the session pooler, SCRAM only, under the pinned root; `DATABASE_URL` staged on `monbro-api-dev`); `migrate` (0001 to 0004); `dev-clock` (made, 0 seconds ahead); `seed` (none yet); `keys` (`SESSION_KEY`, `TOTP_KEY` on `monbro-api-dev`, `MONBRO_STUDIO_COOKIE_KEY` on `monbro-studio-dev`, staged); `test-codes` (2 numbers staged); `staff --command grant --number 1 --role admin` (the account ending 01 made and granted admin; second factor not enrolled, enrolment open until 2026-12-08 16:29 UTC). `supabase-probe`, twice: 9 of 24 checks passed (the Data API's settings expose no schema; the database layer's five; Auth's control; REST's root refused; Storage lists no bucket); REST's 14 tables and GraphQL answered HTTP 503 both times, which the probe failed as "proves nothing"; it printed no code.
    - on this branch (verified in the session): why the 503, by Supabase's troubleshooting pages and a reproduction (PostgREST 16.7 in Docker on the session's Postgres, `docs/LIMITATIONS.md`), not yet by `dev`'s own code: with the Data API off, Supabase keeps PostgREST running on the stand-in schema list `pg_pgrst_no_exposed_schemas`, so it never builds a schema cache and answers 503 `PGRST002` to everything; an open PostgREST without a cache answers the same. `tools/ops/src/supabase-probe.ts`: `probeChecks` runs the settings, the database and the doors in order, telling the doors whether every check before them passed (`settingsClosed`); `noSchemaCache`: at REST's tables and root and at GraphQL, exactly a 503 whose body's `code` is `PGRST002` passes then, its line saying why; otherwise, and for any other 5xx, a 503 without that code, or that answer from Storage, the check fails, a failing 5xx naming PostgREST's code (`PGRST` and three digits, nothing else of the body); the settings check says whether the list is empty or the stand-in; `run.ts` calls `probeChecks`. `supabase-probe.test.ts` 32 tests; five planted mutations caught (plan section 7); `tools/ops` 138 tests; lint, format and typecheck clean.
- **In progress:** PR #23: `ci` on its last commit, then the founder's approval.
- **Next, in order:**
    1. PR #23: wait for `ci` green on its last commit, check it is mergeable, and ask the founder to approve it by decision card at its head; squash-merge there (`gh api -X PUT repos/beurni2/Mon-bro/pulls/<n>/merge -f merge_method=squash -f sha=<head>`); check `ci` on `main`.
    2. Once it merges: `ops supabase-probe` on `main` (the dispatch in section 1.1, "How to run"); done when all 24 checks pass, REST and GraphQL saying "HTTP 503, PGRST002" (which confirms `dev`'s code; if they fail naming another, it is a finding). With the grant made, slice 8b is done (`docs/plans/stage-0.md`); record the run in the next api branch and tell the coordinator. If any other check fails, it is a finding, not a retry. Then slice 8c (`deploy-dev`, `fly.toml`, the web apps' images; deploy the checked image by its digest, keep `--disable-sigusr1`: `docs/plans/stage-0-image.md`).
    3. After slice 8b, with slice 8c or in a PR of its own (`tools/ops`, then a CI-configuration PR): pin the session pooler's host in `tools/ops` as `DEV_PROJECT_REF` is pinned, so only `bootstrap` reads `DEV_DATABASE_ADMIN_URL` and the other database jobs drop it (the `ops` review's finding 1); and give `flyctl` `FLY_NO_UPDATE_CHECK=1` (`tools/ops/src/fly.ts`), belt and braces (finding 3).
    4. The app lane's slice 9 needs nothing from the api lane.
    5. Slice 10b (`REQUIRE_TARGETS`, section 1.1) once the app lane's slice 9 merges; the next CI-configuration PR also gives `ci.yml`'s `guards` checkout `filter: blob:none`, so it stops fetching the `evidence` branch's files, and, unless the app lane's slice 10 (`app-release`) has done it first, makes `tools/ci/app_steps.py` `gradle`'s retry from Google's copy an explicit option, off by default and passed only by `app.yml`'s `shots` job, with a test (ADR-034).
    6. Stage 1's Studio geography slice: S01 names the open localities and zones, not only their counts (the web lane's note, 2026-12-07).
    7. Before `prod`: a scheduled check that the image's base digest is still its tag's newest; the worker's first job deletes dead codes and counters; FQ11's provider brings a per-address limit and an SMS-cost guard (`docs/plans/stage-0-identity.md`, "What these limits don't stop").
- **Blocked or waiting:** nothing. The admin's second factor is enrolled in Studio once slice 8c deploys it; if the enrolment has closed by then (2026-12-08 16:29 UTC), `ops staff --command reset-second-factor --number 1` opens it again.

### 1.3 app lane

**Updated:** 2026-12-08 01:12 UTC, app/st0-handoff-0

- **Started:** the app thread, on 2026-12-08 at 00:49 UTC, after PR #16 (slice 7) merged and the founder said to start it. It keeps this block, the log's section 3.3 and PR table 4.2, and the design line below, which the api lane held until now.
- **PRs:** [PR #18](https://github.com/beurni2/Mon-bro/pull/18), the design PR `app/st0-handoff-0`, opened at `cbfde9f` with `ci` green (run 47960004572), bringing handoffs 0 and 1 into `design/reference/` together: slice 12, taken first so that slice 9 builds B01 and B02 from handoff 1's frames. A fresh review of `fb7a07f` (1 must-fix, 7 should-fix, 9 nits) is fixed or answered (log entry 2026-12-08 01:08).
- **What exists and works (verified):** on this branch:
    - the deliveries as they arrived in `design/reference/claude-design/handoff-0/` (100 files) and `handoff-1/` (133), both zips' SHA-256 matching the api thread's checks, and byte-identical to the zips (the review's `diff -r`);
    - 84 final frames in `design/reference/screens/` (handoff 0's 23, handoff 1's 61), named by inventory slug from each artboard's title, 7 of them narrow or 200 % (`-320`, `-200`), each exactly twice its artboard and byte-identical to its delivered PNG;
    - 22 component sheets in `design/reference/components/` (`components-01a-typographie.png` to `components-14-page-publique.png`), from handoff 0's C01 to C22;
    - `docs/design/handoff-0/check.md` (with the naming script, and D6: the amounts' space before "F"), `docs/design/handoff-1/brief.md` and `check.md`, each file listed with its hash; FQ30 in `docs/QUESTIONS.md` (default "Alloué au Plan d’offre").
- **Design** (`design/reference/INVENTORY.md`):
    - handoffs: 0 and 1 received and checked (their `check.md`): handoff 0 with six differences for the build (D1 to D6), handoff 1 with five (D1 to D5), none blocking. Handoff 1 was sent before handoff 0's sheet was on `main` (the founder's choice, 2026-12-07 12:34 UTC), a departure from `docs/plans/stage-0.md` section 6 that its brief and check record; both entering through one PR, and the full-length frames, are in section 0.8;
    - states: 287 in 72 families (235 app, 52 web). By status: render 5, render · differs 3, spec only 194, new 3, deferred 1, received 75 (21 from handoff 0, 54 from handoff 1), built from components 4 and built 2 (the web lane's S01). 20 of the 28 renders' states now have a final frame, which wins over the render;
    - frames in `screens/`: 84 (77 states). Component sheets in `components/`: 22. Built: 2, and 4 built from components;
    - for the next handoff (Stage 1's, from the app lane): the S01 frames F46 and F47 don't draw (`docs/plans/stage-0-web-studio-frames.md`, "For the next handoff"); and what Claude Design should correct in later frames: a no-break space (U+00A0) before "F", the narrow one only between digit groups (handoff 0's D6, handoff 1's D1); a no-break space before "!" and "?" (handoff 0's D4, handoff 1's D2); no refund's words before the partner's evidence (handoff 0's D3); whole hours as "8 h" (handoff 1's D3); FQ30's label for the pool (handoff 1's D4).
- **Next, in order:**
    1. PR #18: the founder approves it in the thread (by decision card); check it's still mergeable and `ci` green at its head, then squash-merge at that head with a clean message (`gh api -X PUT repos/beurni2/Mon-bro/pulls/18/merge -f merge_method=squash -f sha=<head> -f commit_title=… -f commit_message=…`), check `ci` on `main`, and tell the coordinator.
    2. Slice 9, `app/st0-shell` from `main`: write its plan first (`docs/plans/stage-0-app-shell.md`), then the Expo app at SDK 58 (`docs/plans/stage-0.md` slice 9): B01 and B02 built from handoff 1's F01 to F09 (`screens/B01-*.png`, `screens/B02-*.png`), the four tabs' empty states, Espace Pro's switch, the Lab. Done when `ci` and `app` are green with the Lab's screenshots on `evidence`.
    3. Slice 10 (`app/st0-release`, a freeze), slice 11 (SP1, SP2).
    4. In a rulebook PR of its own, later: `docs/DESIGN-HANDOFF.md`'s "The handoffs so far" table (still "to send once handoff 0's sheet is on `main`").
- **Blocked or waiting:** the founder's approval of PR #18. `design/reference/claude-design/README.md` ("Nothing has been delivered yet"), `components/README.md` ("Empty until handoff 0's design PR") and `screens/README.md` (780 × 1688) are stale, and ADR-021 doesn't let them change: the PR asks the founder whether Claude Code may keep its own READMEs in `design/reference/` current.

### 1.4 web lane

**Updated:** 2026-12-07 18:52 UTC, web/st0-studio-cookies

- **Started:** 2026-12-07 12:29 UTC, once slice 4 (PR #6, `f21a3b6`) merged, at the founder's "yes start it" in the web thread.
- **PRs:** slice 9 (web), PR #8, merged at 14:54 UTC as `72675a1`. PR #11 (Studio from handoff 1's F46 and F47), merged at 16:53 UTC as `d4858d3`. Slice 10 (web), PR #12 (the `web` workflow), merged at 17:52 UTC as `b223a6e`. PR #13 (`docs/TECH-DESIGN.md` section 10's `web` row, ADR-032), approved by the founder by decision card and merged at 18:17 UTC as `b4f9e74` at the head he approved (`9efdfe6`); `ci` green on `main` (run 47888877555). This branch, `web/st0-studio-cookies`, PR #14, from `main` at `b4f9e74`: Studio's sign-in and session cookies sealed with a server-side key (ADR-033, `docs/plans/stage-0-studio-cookies.md`), answering PR #8's privacy review before Studio goes on `dev`; ADR-032 marked approved (section 4.3, "to open").
- **Session checks** (`docs/MILESTONES.md`, "Lanes"): Node 26.14.0 through `/opt/nvm`, pnpm 12.26.0 through corepack. The journal hook does **not** fire in this session, and CodeRabbit's skills are listed: the session's project folder is `/home/user`, not the repository (`docs/LIMITATIONS.md`, 2026-12-07). So `python3 tools/ci/journal_check.py --branch` runs before every push.

**What exists and works (verified):**
- On `main`: `apps/site` (the placeholder home, the legal and support pages' places, FQ28) and `apps/studio` (S01 / Connexion and S01 / Bureau from handoff 1's F46 and F47, PR #9's sign-in contract, every way out revoking the session; `docs/plans/stage-0-web-studio-frames.md`); the copy rule `monbro/no-inline-copy` (ADR-028); Studio 34 unit and 44 smoke tests, the site 26 and 5.
- On `main`, the `web` workflow (`.github/workflows/web.yml`, logic in `tools/ci/web_evidence.py`, 40 tests in `tools/ci/web_evidence_test.py`): a read-only job runs the smoke tests of the apps the branch touched since it left `main` (on `main`, the push) and makes one labelled contact sheet per app and width; the only job that may write checks the files, writes a README and pushes them to `evidence` under `<branch>/<short-sha>/web/`, never forcing. First run on `main`: `evidence` under `main/b223a6e/web/` (118 screenshots, 8 sheets).
- On this branch: `apps/studio/src/seal.ts` seals `__Host-mb_signin`, `__Host-mb_second_factor` and `__Host-mb_session` with AES-256-GCM (Web Crypto; a fresh nonce; `v1|<cookie name>` as additional data; strict base64url; at most 3,800 characters); `src/cookies.ts` seals on write and opens on read, `proxy.ts` opens the session, seals the refreshed one and expires one it can't open; a value it can't open is no step and no session. The key is `MONBRO_STUDIO_COOKIE_KEY` (32 bytes, base64), required against any real API whatever `NODE_ENV` says; a public development key only when Studio shows the contract's fixtures (`src/config.ts` `showsFixtures`), and refused as a configured key otherwise. `instrumentation.ts` checks the key and `MONBRO_API_URL` as the server starts: without either, Studio logs why and answers every path with a 500; the build needs neither. Studio 50 unit tests (`src/seal.test.ts` 11, `src/instrumentation.test.ts` 5) and 48 smoke tests, typecheck, lint, Prettier and build (without the key) pass in the session. `ci` and `web` were green on `8ce99e0` (runs 47890950087, 47890949848; `evidence` under `web/st0-studio-cookies/8ce99e0/web/`).

**In progress:** PR #14, opened at 18:47 UTC after its review (the log entry of 18:44 UTC); `ci` and `web` green on `c961c66` (runs 47894163100, 47894163251; `evidence` under `web/st0-studio-cookies/c961c66/web/`).

**Next, in order:**
1. Push this commit. Done when `ci` is green on it (`web` doesn't run: the commit touches only `docs/`).
2. PR #14 (https://github.com/beurni2/Mon-bro/pull/14): tell the founder it's ready, with a decision card. The secret `MONBRO_STUDIO_COOKIE_KEY` needs nothing from him: slice 8b's `ops` run generates it and sets it on `monbro-studio-dev` without printing it, like `SESSION_KEY` and `TOTP_KEY` (ADR-033). On the merge, tell the coordinator, for the api lane and the setup thread. Done when it is merged at the head he approved.
3. The web lane's part of Gate 0 (`docs/MILESTONES.md`, "Gate 0 evidence"): once the api lane's slices 6, 8b and 8c have merged, sign in to Studio on `dev` with a test number and its second factor, screenshot both apps there at 390 and 1280 points, and write the web lane's part of the Gate 0 report. Done when that part is on `evidence` under `gates/` or handed to the lane that finishes last.

**Blocked or waiting:** step 3 waits for the api lane's slices 6, 8b and 8c. Stage 1's web slices wait for Gate 0.

---

## 2. Audit map

One row per invariant, per acceptance test, per prototype scenario and per spec section with code. Statuses:
- `planned`, `built`, `tested`, `verified on device`;
- `synthetic`, for a money test passed only against the simulated partner (T44);
- `off (pilot)`, for something the pilot leaves out.

The notes give the stage that builds each test. Add rows as code lands; never delete a row.

### 2.1 Invariants

| Rule | Enforced in | Tested by | Status | Notes |
|---|---|---|---|---|
| T1 Server time decides | The formatter reads no clock: `packages/domain/src/format/date.ts` `formatDateTime` and `formatConfirmedAt` take today as `now`: the server's current time as the app keeps it, never a cached answer's own `server_time` (T52). Studio (web lane): every wait and expiry measured from the API's `server_time` plus the time Studio's server measured since (`apps/studio/src/session.ts` `secondsUntil`, `maxAgeUntil`, `needsRefresh`); the resend countdown starts from that wait and the browser only counts the seconds since (`app/connexion/forms.tsx` `ResendButton`); "Dernière actualisation" is the answer's `server_time`. The server (slice 5, `api/st0-schema`): `services/api/src/time/clock.ts`, the only source of the time; `Clock.sample(tx)` reads `clock_timestamp()` in the caller's transaction after its locks, under READ COMMITTED only, as whole microseconds; `GET /v1/health` answers it as `server_time` (`health.ts`). Slice 6: every sign-in command samples the clock after its locks (`services/api/src/auth/sign-in.ts`, `sessions.ts`, `second-factor.ts`, `ops/staff.ts`); codes, tokens, sessions, windows and locks expire by it, never by the device | `packages/domain/src/format/format.test.ts` (every date test passes `now`); `apps/studio/src/units.test.ts` "the cookies' clock (T1)"; `e2e/signin.spec.ts` "staff sign in …" (the resend waits for the server's time); `tests/src/db/clock.test.ts` "reads the time after a lock wait, not the transaction's start (T1)", "refuses to sample outside READ COMMITTED, as the fake clock does"; `services/api/src/time/clock.test.ts`; `tests/src/identity/` with the fake clock ("keeps the resend timer, the server's, and a new code deletes the last; a used one forgets its installation", "takes a code for ten minutes, once", "starts a new window after an hour, whatever its last code's time (no 500 at a window's end)", "works for 15 minutes", "ends 12 hours after its second factor, refreshed or not"), none moving the clock backwards | built | The clock from slice 5; the sign-in's commands from slice 6; every Stage 1 command samples it after its locks; Studio's part against the mock |
| T2 A retail price lasts 24 hours, checked at read time | | | planned |  |
| T3 Windows are half-open, and the server enforces every cutoff | The dev clock only moves forward, so no window that closed reopens on `dev`: `db/dev/dev_clock.sql`'s triggers refuse a smaller offset, a delete and a truncate (slice 5); `ops dev-clock` moves it only to an instant ahead of where it is, never more than 366 days, and never makes it again on a database that holds rows (`tools/ops/src/dev-clock.ts` `moveOffset`, `devClock`; slice 8b) | `tests/src/db/clock.test.ts`; `tools/ops/src/dev-clock.test.ts`; `tests/src/db/ops.test.ts` "moves it forward to an instant, to the microsecond, and never back (T3)", "isn't made again on a database that holds rows" | planned | The dev clock's part only; the windows themselves arrive with Stage 1's prices and requests |
| T4 Instants are stored in UTC and shown in branch time | Shown: `packages/domain/src/format/date.ts` (`formatDateTime`, `formatConfirmedAt`, `formatFullDateTime`) in `BRANCH_TIME_ZONE`, Africa/Ouagadougou, UTC+0; the day and the hour, the full date for detail and assistive technology; FQ29's default for the time of day | `packages/domain/src/format/format.test.ts` ("writes the day and the hour in branch time", "agrees with the time-zone data Node ships for Africa/Ouagadougou, from 1990 to 2040", "refuses anything but a UTC instant", "writes the weekday, the date with its year and the time") | built | Stored in UTC from slice 5; on screens from Stage 1 |
| T5 Only `dev` has a clock that can move | `db/dev/dev_clock.sql` (outside the numbered migrations: one row, an offset that only grows, made as `monbro_app`); `services/api/src/time/clock.ts` `prepareClock`: `prod` refuses a database with `app.dev_clock` and its query has no offset; `dev` refuses one without it, with it altered, or without its one row (which `dev_clock.sql` makes) | `tests/src/db/clock.test.ts` ("starts at offset 0 with its one row, and samples nothing without it", "is chosen on a database with no dev clock, and dev refuses that database", "is chosen once db/dev/dev_clock.sql has run, and prod then refuses the database (T5)", "adds the offset to Postgres's own clock, which moves forward only (T3)", the triggers and row-level security checks); `services/api/src/time/clock.test.ts` | tested | The dev clock (ADR-011), slice 5; on `dev` from slice 8b's `ops` |
| T6 One authorization module | `services/api/src/authz/decide.ts` `decide(actor, request, now)`, `now` the server's `ServerNow`: guests, people with branch grants (`authz/actor.ts`), Studio staff with a second factor; the rules from the contract's Stage 0 and 1 operations, staff management included (`staff.manage`, `grant.revoke`). Slice 6: the session check makes the actor from the session and the database alone (`services/api/src/auth/sessions.ts` `authenticate`, an `onRequest` hook in `app.ts` on every non-public operation, before the body is read), then asks `decide` for the kind of session the operation needs (`app.ts` `callerKind`: `studio.call` with the declaration's roles, `session.own` for signing out, named by its operation (`ANY_SESSION`), `app.call`); a right `studio` code, and a second factor's token, go on towards a Studio session only on `decide`'s `studio.sign_in` with the account's active roles (`auth/sign-in.ts`, `auth/second-factor.ts`); `GET` and `PATCH /v1/me` ask `decide` for `account.own` (`me.ts`), the overview for `studio.call` with its declaration's roles (`studio.ts`); a Studio session's roles are read at each request (`auth/roles.ts` `activeStudioRoles`) | `services/api/src/authz/decide.test.ts` (each principal and branch role, revoked and expired grants, another merchant's and branch's staff, Studio without a second factor; "refuse the merchant's record, changes and staff to its other staff, who can see it, and hide a grant from them"; "lets any signed-in actor end its own session", "lets an app account call the app's operations, and asks a Studio session to sign in to the app", "goes on from a right Studio code towards Studio only with an active Studio role (T21)"); `tests/src/identity/sessions.test.ts` "opens Studio's routes and not the app's, and an app session opens the app's and not Studio's", "is checked before the body is read: no session, or the wrong kind, learns nothing from what it sent"; `me.test.ts` "answers a guest and a Studio session UNAUTHENTICATED"; the privacy matrix's rows for the nine sign-in operations, as all six active roles | built | Slice 5; routes ask it from slice 6. The privacy matrix (`tests/src/privacy/`) runs every registered route as every role |
| T7 Not found means not found | Declared in the contract: `packages/contracts/src/operation.ts` `standardErrors` gives NOT_FOUND to every operation naming something in its path or its body, and FORBIDDEN to Studio's before any lookup; each Studio operation names its roles (`studioRoles`, `x-studio-roles`). The API (slice 5): a path it doesn't serve, and every operation not built yet, answers the neutral 404 (`services/api/src/app.ts` `setNotFoundHandler`), and so does a path Fastify can't read (`beforeRouting`, Fastify's `frameworkErrors`); `authz/decide.ts` answers NOT_FOUND for what isn't the caller's. Slice 6: every refused token answers UNAUTHENTICATED alike (missing, malformed, unknown, expired, revoked, of another kind); a second factor's token is checked before the role; an interest names nothing before Stage 1 (NOT_FOUND) | `packages/contracts/src/contract.test.ts` "lists every error it can return under its status", "names its Studio roles if it's Studio's, and only then"; `services/api/src/app.test.ts` (neutral 404s; "answers a path it can't even read with the neutral NOT_FOUND, its headers and its log line, never echoing it"); `authz/decide.test.ts`; the privacy harness's T7 checks on routes with ids, proved on planted faults (`tests/src/privacy/harness.test.ts` "catches a hidden object whose 404 differs from a guessed id's, in its message or a header", "lets a route answer UNAUTHENTICATED before any lookup, the same for every id, and catches one that doesn't"); `tests/src/identity/sessions.test.ts` "is refused alike when missing, malformed, unknown, of another kind or another scheme"; `studio.test.ts` "checks the token before the role …" | built | Slice 5; slice 6's routes have no ids in their paths; on each route with ids as it's built |
| T8 The budget stays with the buyer | | | planned | The leak scanner's budget sentinel |
| T9 Projections are whitelists | Declared in the contract: one answer schema per audience in `packages/contracts/src/schemas/`. The API (slice 5): `services/api/src/authz/projections.ts` `project` and `WHITELISTS`, one per audience, refusing a nested object until nested whitelists exist; the health check answers through it. Slice 6: the audiences `self` (CodeChallenge, SignedIn, Session, SecondFactorNeeded, SecondFactorEnrollment, Me) and `studio` (StudioOverview), with nested objects (`name:Schema`, `name:Schema[]`) | `contract.test.ts` "the projection rules"; `src/strict.ts` `unknownKeys` on every example and every mock answer (`mock.test.ts`); the leak scanner with its own copy of the whitelists (`tests/src/privacy/scanner.ts` `SCANNER_WHITELISTS`), on every answer of the matrix (`matrix.test.ts`); its teeth in `scanner.test.ts` ("catches a field the contract allows but the audience's whitelist doesn't list"); `services/api/src/authz/projections.test.ts` (3); `projections.test.ts` (4); the scanner's own `self` and `studio` lists on every answer of the matrix's sign-in rows | built | Slice 5's `everyone`; slice 6's `self` and `studio`; each audience as its answers arrive |
| T10 Competing shops never see each other | | | planned |  |
| T11 A private answer stays private | | | planned |  |
| T12 A buying plan shows aggregates only | | | planned |  |
| T13 Restricted data stays restricted | Declared in the contract: answers carry a phone's last two digits only (`phone_suffix`). Studio (web lane): tokens, the TOTP step and the SMS challenge only in `__Host-` HttpOnly, Secure, SameSite=Strict cookies (`apps/studio/src/session.ts`, `src/cookies.ts`), sealed with AES-256-GCM under Studio's key (`src/seal.ts` `seal`, `unseal`, `cookieKey`; the key checked at startup by `instrumentation.ts` `register`; ADR-033), so the number and the tokens never sit in a cookie in clear; the masked destination from `phone_suffix`; the number typed comes back only in the answer to its own refused POST, to keep it in its field. The server (slice 5): the number in `app.user_phone`, apart from the profile (`db/migrations/0003_identity_geography.sql`); the API logs one line per answer with the route, never ids, headers, bodies or an error's message (`services/api/src/app.ts`, `health.ts` `errorKind`); a failed migration is named by the database's error code and identifiers, never the driver's message (`services/api/src/db/migrate.ts` `describe`); the connection's errors never quote the URL (`db/connection.ts`). Slice 6: codes and tokens stored only as keyed hashes (`services/api/src/auth/tokens.ts`), TOTP secrets sealed (`seal.ts`); answers carry the number's last two digits only; no handler logs a number, a code, a token, a challenge or an installation; the staff-grant script prints the last two digits only; configuration errors never quote a value (`config.ts`) | `contract.test.ts` "carries no phone number but its last two digits", "carries a token, a secret or a code only in the sign-in answers"; `apps/studio/e2e/signin.spec.ts` "staff sign in with the SMS code, then the second factor, and reach the overview" (cookie flags, nothing in `document.cookie`, no token or full number in the page, the sign-in cookie sealed); `apps/studio/src/seal.test.ts`; `apps/studio/src/instrumentation.test.ts`; `apps/studio/e2e/overview.spec.ts` "a session sealed with another key / in clear / sealed for another cookie is no session" (dropped, no notice, no API call); `e2e/signin.spec.ts` "a sign-in step kept in clear, as before sealing, is no step"; `tests/src/db/identity.test.ts` "has no column that holds the number, so a read of the profile can't carry it"; `services/api/src/app.test.ts` (no token, cookie, number or id in the logs); the leak scanner's sentinels and log checks (`tests/src/privacy/scanner.ts` `scanLogs`, `LOG_FIELDS` with pino's fields pinned to the process's own, `topLevelKeys` against a repeated key, `normalized`; the request's own cookie, user agent, request id, referer and query sent as sentinels by `harness.ts` `requestProbe`; `scanner.test.ts` "catches a phone number, a token, a sentinel and a field the API's lines don't have, in a log line", "catches an answer that echoes what the request carried: a cookie, a user agent, a client's request id", "catches a value hidden under pino's own field names, repeated or not the process's own"; `harness.test.ts` "catches a path id in a log line"); `tests/src/db/migrations.test.ts` "name a failed file by the database's error code and names, never a value from its rows, at its commit too (T13)"; `tests/src/identity/sign-in.test.ts` "answers the same … and keeps only a hash", "never carry a number, a code, a challenge, a token or an installation"; `staff.test.ts` (what it prints); `services/api/src/auth/config.test.ts`; the matrix's planted numbers, installations, names, challenges and each request's fresh tokens (`harness.ts` `credentials`, `State.request`), each sign-in number's code fixed before it's asked for and planted (`world.ts` `plantedCode`, `signInNumber`), every token, challenge and enrolment secret an answer hands out kept out of the logs (`harness.ts` `handedOut`), and only the API's own answer headers (`scanner.ts` `ANSWER_HEADERS`); the steps a cell takes before its request (`harness.ts` `inject`) scanned too, once the cell's own values are planted; with their teeth in `harness.test.ts` "catches a value a cell's request planted, echoed back or logged, and a session's token echoed back", "catches a code in a header of the answer's own, and a challenge the answer handed out in a log line", "scans a step's answers and the world's values planted during a request, and passes an honest app", `scanner.test.ts` "catches a header the API's answers don't have, whatever it carries, and Retry-After off a 429", and `matrix.test.ts` "fixes each sign-in number's code before it's asked for, and plants it for no answer and no log line"; an ended code forgets its installation (`db/migrations/0004_sign_in.sql`; `sign-in.test.ts` "keeps the resend timer, the server's, and a new code deletes the last; a used one forgets its installation"); the staff-grant script prints only an unexpected error's kind (`ops/staff-main.ts`); slice 8b's `ops` scripts name a number by its last two digits and a failure never by a driver's message (`tools/ops/src/output.ts` `redactor`, `failureText`), and `ops staff` takes its number from `DEV_TEST_CODES` by position, never from a workflow's input, which a public repository shows (`tools/ops/src/run.ts` `nthTestNumber`), with their tests in `tools/ops/src/output.test.ts` and `run.test.ts` ("takes the number from DEV_TEST_CODES by its position") | built | The leak scanner's sentinels from slice 5; sign-in's codes and tokens from slice 6 |
| T14 Attachments and documents are private, and photos lose their location | Declared in the contract: the only URLs are the uploader's signed upload URL, Studio's short-lived document URL and public photo derivatives | `contract.test.ts` "carries a URL only where the audience is the caller alone or the file is public", "carries no document's contents or storage path" | planned | The worker's checks from Stage 1 |
| T15 Supabase stays closed | `db/bootstrap.sql` (`monbro_app` owns `app`; no USAGE for Supabase's roles or PUBLIC; none of `anon`, `authenticated`, `service_role` and `authenticator` a member of `monbro_app`); `db/migrations/0001_close_data_api.sql`; the runner's `closedProblems` check after every file (`services/api/src/db/migrate.ts`: privileges on relations, columns, routines, types and sequences, forced or missing row-level security, policies, owners, SECURITY DEFINER or no `search_path`, objects outside `app`, large objects, the ledger's triggers and rules, an API role in `monbro_app`); every table with row-level security and no policy. Slice 6: `db/migrations/0004_sign_in.sql`'s seven tables, each with row-level security and no policy, checked by the runner. Slice 8b: the Supabase probe (`tools/ops/src/supabase-probe.ts`): the Management API's Data API settings expose no schema (`dataApiChecks`); as `monbro_app`, nothing in `app` open, no API role in `monbro_app`, Storage's tables with row-level security and no policy, no schema list of `authenticator`'s own (`databaseChecks`); with the publishable key, REST's root and each table of `app` refuse (a 4xx; any answer is the schema served), GraphQL refuses or answers with no data, Storage lists nothing, a 5xx fails except PostgREST's 503 `PGRST002` at REST and GraphQL, its answer with no schema cache (the Data API off), which passes saying so when every check before the doors passed (`noSchemaCache`, `probeChecks`, slice 8b's third PR), all after a control that the key is answered (`doorChecks`); the Management API's answer's JWT secret held by the redactor. Slice 8b's PR 2: `tools/ci/ops_steps.py` `run` refuses any `SUPABASE_PROJECT_REF` but `monbro-dev`'s (`DEV_PROJECT_REF`), so `ops` acts on no other project | `tests/src/db/closed.test.ts` (no privilege for PUBLIC, `anon`, `authenticated` or `service_role` on `app` or anything in it; row-level security on every table, no policy); `closed.test.ts` "is open to an API role that becomes a member of monbro_app, and the runner's check says so"; `migrations.test.ts` ("keep nothing of a file that would open the schema app (T15)", one case per opening; "stop when the schema is open after a file's commit, from code that ran at the commit (T15)"); `bootstrap.test.ts`; the probe's settings and doors against a fake Supabase (`tools/ops/src/supabase-probe.test.ts`: "pass when they expose no schema", "fail on a schema exposed", "asks no door when the key isn't answered", one case per open door, a table's empty list and a 5xx at REST, its root and GraphQL among them; "pass, saying so, when REST and GraphQL answer PostgREST's 503 PGRST002 and every check before passed", "fail on PostgREST's 503 PGRST002 when a check before failed…", "the whole probe" (its order; `PGRST002` failing when the settings expose a schema or a database check fails), and a bodiless 503, a 500 naming `PGRST002` and Storage answering it each failing); `tools/ci/ops_steps_test.py` `RunTest.test_another_project_is_refused_without_naming_it` and its database layer against Postgres (`tests/src/db/ops.test.ts` "the probe's database layer…": a grant to `anon`, `monbro_app` given to an API role, `authenticator`'s own schema list, a policy on Storage's objects, Storage's buckets left open, each caught) | tested | Slice 5, on `ci`'s Postgres made like Supabase's; the founder turned `monbro-dev`'s data API off (2026-12-07); the probe's first runs on `dev` on 2026-12-08 (runs 47986944117, 47987110473): the settings, the database layer, Auth's control, REST's root and Storage passed; REST's tables and GraphQL answered 503 (no code printed; `PGRST002` by Supabase's documents and a local reproduction), read as closed from slice 8b's third PR (`api/st0-ops-probe`) when the other layers pass, whose run after its merge is the proof |
| T16 Public pages and links grant nothing | | | planned |  |
| T17 A zone is where someone shops; a branch is where they collect | `db/migrations/0003_identity_geography.sql`: country, locality, zone; Mes zones (`app.buyer_zone`) tied to the buyer's own locality by two composite foreign keys | `tests/src/db/identity.test.ts` ("refuses a zone of another locality, however the row names the locality", "refuses to move a buyer to another city while the old city's zones remain") | built | Zones from slice 5; branches from Stage 1 |
| T18 Pickup acceptance is explicit and scoped | | | planned |  |
| T19 Accounts gate actions, and the destination survives sign-in | | | planned |  |
| T20 The server decides branch scope | `services/api/src/authz/decide.ts` (`rolesAt`, `worksAt`): roles at a branch from the caller's active grants, never from the phone's chosen branch | `services/api/src/authz/decide.test.ts` ("isn't part of an actor: only the grants decide", "show a branch to the owner and to that branch's own staff, and hide it from another branch's (T7)") | built | Slice 5; capabilities per action from Stage 1 |
| T21 Sign-in and recovery are bounded | Declared in the contract: the code's answer is the same whether or not the number has an account or is Studio staff; codes, resends and tries limited per number and per installation (a hint), codes bound to the installation that asked and checked before anything about the number is looked up; a right `studio` code for a number that isn't staff answers FORBIDDEN with no account and no session; second-factor tokens bound to their installation and the Studio role checked again; TOTP failures per account; an invitation shows an invited person by their number's last two digits only (`packages/contracts/src/operations/identity.ts`, `schemas/identity.ts`, `schemas/pro.ts` `StaffGrant`) Studio (web lane): the second factor before any Studio session; `installation_id` on all four sign-in calls; FORBIDDEN at the code, the enrolment or the second factor, and a `signed_in` answer to a Studio code, end the sign-in keeping nothing; the server's resend timer and tries left shown as given (`apps/studio/app/connexion/actions.ts`, `src/steps.ts` `failure`). The API (slice 6): `services/api/src/auth/sign-in.ts` (a code asked for without looking anything up; the limits per number and per installation in `limits.ts`; the code checked first, against its installation; the account looked up only after a right code; FORBIDDEN and nothing written for a non-staff Studio code), `second-factor.ts` (the token checked before the role, which counts only roles granted by the token's issue; enrolment only inside the window; a new secret voids the old; no code twice in its step; five failures lock until `ops`, answering RATE_LIMITED with the contract's longest wait; the role asked of `decide` as `studio.sign_in`, as at the code), `sessions.ts` (refresh bound to the installation, rotation with a 30-second retry from a stored random seed, reuse revoking the session; Studio's 12 hours, `second_factor_at`), `handlers.ts` (installation ids in lower case), `ops/staff.ts` (grant; revoke, which ends the account's Studio sessions; reset; unlock). What the limits don't stop (anyone spending a number's tries; installation ids chosen by the caller) is in the plan's "What these limits don't stop" and FQ11 | `contract.test.ts` "show an invited person by the last two digits of their number only (T21)", "are promised at sign-in: the code checked first, FORBIDDEN with no account, the role checked again", "take a code request only with the installation it's bound to (T21)", "take the second factor's token only with the installation that verified the code (T21)"; `mock.test.ts` "answers FORBIDDEN to a Studio sign-in by a number that isn't staff"; `apps/studio/e2e/signin.spec.ts` (25 tests, against the mock: "staff sign in …" checks the installation on every call, "a number that isn't Studio staff is refused at its code …", "a session answered to a Studio code … is refused and never kept", "a role revoked since the code is refused at the second factor" and "… at the enrolment"); `apps/studio/src/units.test.ts` "a step's copy for a refusal"; `tests/src/identity/` (`sign-in` 17, `studio` 15, `sessions` 15, `staff` 7, `recovery` 3, PR #9's list among them; the review's regressions: "starts a new window after an hour …", "takes an installation id in capitals …" at the code, the second factor and the refresh, "says when the next code can come …", "spends the code it refuses …", "ends a role … which a new grant doesn't revive, nor an earlier token", "… unlock clears five wrong tries on one code", "renews an app session past its first 30 days, at each refresh"); the scanner's check that every RATE_LIMITED carries `Retry-After`, the body's wait (`tests/src/privacy/scanner.ts`; `scanner.test.ts` "catches a 429 without Retry-After, or with one that isn't the body's wait") | tested | The API from slice 6; on `dev` from slice 8b, with the founder's test numbers |
| T22 One physical ledger | Declared in the contract: every movement carries its four deltas, the line's version after it and who recorded it; a count carries the version it started from; a variant merge records `merge_out` and `merge_in` (`packages/contracts/src/schemas/stock.ts`, `schemas/studio.ts` `VariantMerge`) | `contract.test.ts` "take a count only with the version it started from", "take a stock movement by its reason" | planned | The ledger itself from Stage 1 |
| T23 Allocation is checked against free stock | | | planned |  |
| T24 The database decides races, in one lock order | | | planned |  |
| T25 A handover happens once | | | planned |  |
| T26 Requests are versioned | | | planned |  |
| T27 Offers are versioned | | | planned |  |
| T28 Price types never mix | | | planned |  |
| T29 Interest is not money | | | planned |  |
| T30 Counts are exact and idempotent | | | planned |  |
| T31 Terms are validated and versioned | | | planned |  |
| T32 One payment model, one unit, one place | | | planned |  |
| T33 Checkout is a fresh quote and one attempt | | | planned | Stage 6 |
| T34 Only partner evidence confirms | | | planned | Stage 4 (adapter), Stage 6 (campaigns) |
| T35 A hold expires but proves nothing | | | planned |  |
| T36 The close is serialized and immutable | | | planned | Stage 6 |
| T37 Full is a display state | | | planned |  |
| T38 Whole F CFA, in separate buckets | | | planned |  |
| T39 The arithmetic is the spec's | | | planned |  |
| T40 The journal mirrors the partner | | | planned |  |
| T41 A refund is an obligation first | | | planned |  |
| T42 Settlement waits for eligibility | | | planned |  |
| T43 No automatic forfeiture; no lone manual release | | | planned |  |
| T44 No real money without a contracted partner | Declared in the contract: turning paid joins on outside `dev` answers STATE_CONFLICT until the partner's evidence is recorded, and the switch is necessary but not sufficient (`packages/contracts/src/schemas/studio.ts` `FeatureKey`, `operations/studio.ts` `applyFeatureSwitch`) | | planned | Paid joins off outside `dev` (FQ21) |
| T45 Savings need evidence | | | planned |  |
| T46 Few, deduplicated, private notifications | | | planned | Push from Stage 5 (FQ12) |
| T47 French copy is exact | The copy lint: `packages/domain/src/copy/rules.ts` `lintEntry` (product names, tu and vous by audience, status words under their keys) over every string file, `packages/domain/src/copy/cli.ts` (`pnpm lint:copy`, `ci` step `copy-lint`); string files per ADR-028. Web lane: `apps/site/strings/buyer.json`, `apps/studio/strings/studio.json` through each app's typed `t()`, and the ESLint rule `monbro/no-inline-copy` (`tools/lint/no-inline-copy.js`) against copy written into `apps/**/*.tsx` | `packages/domain/src/copy/rules.test.ts`, `strings.test.ts`, `cli.test.ts`; `apps/site/src/no-inline-copy.test.ts` (19 cases) | built | The copy lint's part, tested, with the names always capitalised (FQ27, ADR-030); no string file exists until slice 9. The specs' exact strings and templates are checked with each screen |
| T48 Amounts and dates have one format | The copy lint (`rules.ts`): a no-break space before "!", "?", ":" and ";", and no amount or currency typed into a string. The formatter: `packages/domain/src/format/amount.ts` (`formatAmount`, `formatAmountShort`, `spokenAmount`) and `date.ts`. Studio (web lane): dates through `date.ts`'s `formatDateTime` (`apps/studio/app/(studio)/page.tsx`, `app/connexion/actions.ts`); waits with each number held to its unit by a no-break space (`apps/studio/src/format.ts` `duration`, `strings/studio.json` `duration.*`) | `packages/domain/src/copy/rules.test.ts` ("French punctuation", "amounts come from the formatter"); `packages/domain/src/format/format.test.ts` ("writes whole francs in groups of three", "reads back to the same number"); `apps/studio/src/units.test.ts` "dates and waits (T48)" | built | Studio uses it from `web/st0-studio-frames`; the app's screens from Stage 1 |
| T49 Meaning never rides on colour alone | Studio (web lane): the destinations Stage 0 doesn't build listed under a visible "Pas encore disponibles", not dimmed (`apps/studio/app/(studio)/layout.tsx`); the current sign-in step in bold as well as `aria-current`, and the verified number's card with its check (`app/connexion/page.tsx` `Steps`, `forms.tsx` `SecondFactorStep`); a wrong code's cells with a critical edge and the message in words; a disabled button drawn dashed (`app/globals.css`); a failure's panel says it in words as well as its critical edge | `apps/studio/e2e/overview.spec.ts` "the empty overview …" ("Pas encore disponibles" and its six items); the screenshots | planned | Studio's part; the app's from its slice 9 |
| T50 Native first; Claude Code never designs | Nothing in the product yet (no app code before slice 9). The sources it builds from: `design/reference/`: the deliveries as they arrived (`claude-design/handoff-0/`, `handoff-1/`), the frames and sheets copied from their PNGs unchanged (`screens/`, `components/`), each listed with its hash in `docs/design/handoff-<n>/check.md` | none yet: no app code exists before slice 9 | planned | Handoffs 0 and 1 received on 2026-12-08 through the app lane's design PR; screens are built from these frames from slice 9 on |
| T51 Usable by everyone | Web lane: labels tied to fields, errors announced and focused, what was typed kept after a refusal, the six-digit code one input that takes a pasted code and works before the page's JavaScript (`apps/studio/app/connexion/forms.tsx` `CodeField`), 48-point targets, a skip link, a sunshine focus ring on the forest rail, the narrow "Menu" with Escape (`app/(studio)/menu.tsx`), the type scale in rem (`app/globals.css` in each web app) | axe (WCAG 2.2 A and AA) and the no-sideways-scroll check at 390, 320, 390 with 200 % text and 1280 in every web smoke test (`apps/*/e2e/helpers.ts` `accessible`, `shoot`); `src/type-scale.test.ts`; `apps/studio/e2e/signin.spec.ts` "a pasted code with a space in it is one code …", "without the page's JavaScript, the code is a plain field that still signs in" | built | The web apps' part, against the mock; the app's comes with slice 9 (app); screen readers on real devices at each gate |
| T52 Built for weak networks | | | planned |  |
| T53 Home leads with the buyer's next action, and empty states are honest | | | planned |  |
| T54 Every write is one command | Declared in the contract: `Idempotency-Key`, kept per caller, on every operation that creates something, `If-Match` on every change to a versioned record (`src/operation.ts`, `src/document.ts` `parameters`). Slice 6: each sign-in command is one transaction with its locks in a fixed order, then the clock, then its writes; `PATCH /v1/me`: the session check refuses the wrong kind of session before the body is read (`app.ts`); then, with a well-formed `If-Match`, the account's row is locked, the clock read (T1), the authorization module asked about the account, and the version compared; with none, the authorization module first, then INVALID_REQUEST naming the header (`services/api/src/me.ts` `updateMe`) | `contract.test.ts` "takes an Idempotency-Key when a retry must get the first answer back, and If-Match when it changes a versioned record"; `mock.test.ts` "requires If-Match on a change and an Idempotency-Key on a creation"; `tests/src/identity/me.test.ts` "changes the name under If-Match …", "lets one of two changes at the same version through …", "answers a missing or malformed If-Match INVALID_REQUEST …"; `sign-in.test.ts` "signs in once when the same code is verified twice at once" | planned | If-Match from slice 6; idempotency keys with Stage 1's first creations |
| T55 Jobs are idempotent and never decide access | | | planned |  |
| T56 Partner events are kept, checked and replayable | | | planned |  |
| T57 Secrets stay out | `services/api/src/auth/config.ts`: `SESSION_KEY` and `TOTP_KEY` read once at start, 32 bytes in base64url or refused, never quoted in an error; `DEV_TEST_CODES` refused in `prod` (slice 6). The API's image (`infra/api/Dockerfile`) sets only `NODE_ENV`, and its context is an allowlist (`infra/api/Dockerfile.dockerignore`) of the API's and the contract's source and manifests, without tests, their doubles or dotfiles; the root `.dockerignore` lets nothing in, for a builder that reads only it (slice 8a). Slice 8b: the API's link to Supabase's pooler trusts only Supabase's root and signs in with SCRAM only (`services/api/src/db/tls.ts`, `connection.ts`); the `ops` scripts read each secret from the environment and never quote one (`tools/ops/src/environment.ts` `readVariables`), give `flyctl` only its token and `HOME` and secrets on standard input (`fly.ts`), send `monbro_app`'s password as a SCRAM verifier on psql's standard input (`bootstrap.ts`, `scram.ts`), generate the keys and stage them unprinted (`run.ts` `keys`), and print every line through a redactor that knows the secrets by name and shape (`output.ts`); the `ops` workflow gives each script's job only that script's secrets, from the environment `dev`, which only `main` reads (`.github/workflows/ops.yml`, `tools/ci/ops_steps.py` `SCRIPTS`, `SECRETS`) | `services/api/src/auth/config.test.ts`; `services/api/src/db/tls.test.ts`, `connection.test.ts`, `tls-handshake.test.ts` (a forged or misnamed certificate, or a server offering no TLS, gets no startup message, also under `NODE_TLS_REJECT_UNAUTHORIZED=0`); `tools/ops/src/output.test.ts`, `fly.test.ts`, `scram.test.ts`, `run.test.ts` (no secret in any line or failure, `expectNoSecret`); `tests/src/db/ops.test.ts` "the bootstrap, as ops runs it"; `tools/ci/ops_steps_test.py` (`WorkflowFileTest`: each job's secrets are its script's, every `${{ … }}` in the file is known); `services/api/src/image.test.ts` ("names no secret…", the allowlist's tests, "has a root .dockerignore that lets nothing in…", `strayFiles`); `services/api/scripts/image.ts` `check`, run by `ci`'s `web` step (the image's settings name no secret; no file but TypeScript, JSON and YAML and no dotfile outside `node_modules`) | built | Slice 6's keys; staged on `dev` as Fly secrets by slice 8b's `ops keys`, without printing them, once its workflow is on `main` |
| T58 Checks only get stronger | `tools/ci/ci_config_guard.py` (guard 1: CI configuration changes alone); `tools/ci/journal_check.py --branch` (guard 2); `tools/ci/ci_steps.py` `Steps.ratchet` (no target that reached `main` disappears), `REQUIRE_TARGETS` and `REQUIRED_IN`; all run by `.github/workflows/ci.yml`'s `guards` job | `tools/ci/ci_config_guard_test.py`; `tools/ci/ci_steps_test.py` (`RatchetTest`, `WorkspaceGateTest`, `TargetsTest`, `RequiredPackagesTest`, `WorkflowTest`); `tools/ci/journal_check_test.py`; `tools/ci/web_evidence_test.py` (`Workflow`: the `web` workflow's trigger paths equal `tools/ci/web_evidence.py`'s, only its `publish` job may write, and that job installs nothing from the workspace; `Check` and `Publish`: the writing job refuses any file but an app's PNG screenshots and its JPEG sheets, writes the README itself, and never forces); `tools/ci/app_steps_test.py` (`Workflows`: `app`'s trigger paths equal `app_steps.py`'s, `app-preview` runs only by hand, only the `publish` jobs may write and they install nothing, `EXPO_TOKEN` reaches one step of one job in the `preview` environment, every action pinned; `Gate`: once `main` has the app, a branch without it fails `app`; `Check`: `evidence` takes only the screenshots, sheets and side-by-sides); `tools/ci/ops_steps_test.py` (`ops` runs only by hand and from `main`, one job per script in `dev`, ci.yml's pins, flyctl by its checksum) | tested | Green in the session and on GitHub (PR #3, run 47719794710). `.github/workflows/web.yml` (slice 10, PR #12, on `main` since `b223a6e`): the screenshots' push to `evidence` in a job that installs nothing from the workspace and reads no image. `REQUIRE_TARGETS` (with `REQUIRED_IN`) is False until section 1.1's step 4, after both slice 9 PRs |
| T59 Migrations expand, migrate, contract, and snapshots survive | `services/api/src/db/migrate.ts`: numbered files, each applied once in its own transaction under an advisory lock, with a SHA-256 ledger that refuses a changed, missing, repeated or stray file; `db/migrations/0002_shared_rules.sql`: enums as text with a CHECK, so a migration widens one without rewriting a type | `tests/src/db/migrations.test.ts` | built | Slice 5; the expand and contract order is each migration's own, checked in review |
| T60 Test data is synthetic | The mock's fixtures: `packages/contracts/src/fixtures/world.ts` (synthetic +226 0000 00xx numbers, fictional addresses, the mock's own tokens, no photographs). The web apps' tests type only +226 00 00 00 0x numbers (`apps/studio/src/units.test.ts`, `e2e/signin.spec.ts` `NUMBER`). The server's tests (slice 5): numbers in the same `+226 00` range (`tests/src/privacy/world.ts` `phoneSentinel`, `services/api/src/app.test.ts`, `tests/src/db/identity.test.ts`). Slice 6: `tests/src/accounts.ts` `syntheticNumber`, the matrix's `world.ts` and the API's unit tests, all in `+226 00` | Read in review | built | Slice 4; the web apps from slice 9; the server from slice 5 |
| T61 Expo Go compatibility until the store switch | In part (slice 7, on its branch): `app-preview` publishes only an app whose runtime version is Expo Go's for its SDK (`tools/ci/app_steps.py` `expo_go_runtime`, `update_group`); the module check proper comes with the app's `test:app` (slice 9) | `tools/ci/app_steps_test.py` `Preview` | planned | Until Stage 5 (ADR-007) |
| T62 What V1 leaves out stays out | The copy lint (`rules.ts`): "Force du Nombre", "Bons plans du jour", "Déstockage" | `packages/domain/src/copy/rules.test.ts` ("nothing outside V1") | built | No feature outside V1 exists to check yet |
| T63 No third party sees personal data without approval | Web lane: Next's telemetry off in every script (`apps/*/package.json`), a content security policy allowing this origin only and HSTS (`apps/*/src/headers.ts`), set on every request, prefetches included (`apps/*/proxy.ts`), fonts served by each app, the QR code drawn on Studio's server | `apps/site/e2e/site.spec.ts` "the home … loads nothing from elsewhere"; `apps/*/src/units.test.ts` "headers" | built | The web apps' part |

### 2.2 Acceptance tests for local shopping (spec §36)

| Test | Scenario | Tested by | Status | Notes |
|---|---|---|---|---|
| A01 | Guest selects Pissy, opens a reservable daily retail quote and signs in to reserve. → Return to the quote with the guest’s selection preserved. Confirm branch and current stock. | | planned | Stage 3 (a reservable retail quote) |
| A02 | Buyer adds Ouaga 2000 to one request and later changes defaults. → Existing request snapshot survives. Only newly eligible branches get the expansion dispatch once. | | planned | Stage 2 |
| A03 | Merchant reads an assigned TV request. Competing merchant opens its offer URL. → Request omits private ceiling and phone. Competitor cannot access the other quote, thread or attachments. | | planned | Stage 2 |
| A04 | Buyer materially changes requested model while an offer for the original model is active. → Prior offer is labeled stale and cannot reserve without new confirmation. Accepted earlier reservations keep their snapshot. | | planned | Stage 2 |
| A05 | Request expires, its reservation releases, buyer tries to resume. → Release stock once. Require explicit renewal before routing the expired request again. | | planned | Stage 2 |
| A06 | Rice quote was confirmed at 09:00. Query next day at 08:59:59 then 09:00. → Visible then excluded. A different brand/pack/grade is never in the exact-price range. | | planned | Stage 3 |
| A07 | Two buyers ask for the same rice and zone. Seller privately quotes only Debby. → The branch receives one consolidated request. Only Debby sees her private answer. Public retail price requires express general confirmation. | | planned | Stage 3 |
| A08 | Two shoppers reserve the last unit under compatible private offers. → One successful reservation. The other shopper sees an explicit stock conflict. A release returns the unit to usable branch stock. | | planned | Stage 2 |
| A09 | Branch has 50 TVs, 30 allocated to a campaign and 5 ordinary reservations. Merchant allocates 16 more. → Reject the new allocation. A 15-unit allocation can succeed. Held campaign places are already inside the 30. | | planned | Stage 1 (ledger), Stage 6 (campaign pools) |
| A10 | A cashier redeems one pickup code twice or uses another branch’s cashier account. → One eligible fulfillment and sale. Wrong-branch attempt is rejected with no disclosure. | | planned | Stage 2 |
| A11 | The private ceiling is 150 000 F. The campaign’s provisional price is 140 000 F and its maximum is 160 000 F. → It fails normal budget matching. A higher maximum requires explicit buyer acceptance. Joining requires separate payment authorization. | | planned | Stage 6 |
| A12 | User favorites an item and creates a conditional-tier alert. → No reserved stock, campaign place or merchant buying request. Copy identifies the conditional price. | | planned | Stage 3 (alert), Stage 6 (conditional tier) |
| A13 | Successful prepaid purchase is refunded or later canceled. → Correct documented savings once. Refund difference alone never creates savings. | | planned | Stage 3 (savings), Stage 6 (prepaid purchases) |
| A14 | Branch is suspended or a zone is deactivated. → Suppress applicable new activity, preserve existing support and transaction access, and give affected buyers a recovery path. | | planned | Stages 1 and 2 |

### 2.3 Acceptance tests for buying plans (spec §37)

| Test | Scenario | Tested by | Status | Notes |
|---|---|---|---|---|
| P01 Creator and repeat join | Debby publishes one plan. Under the proposed creator-count rule 46 other distinct people joining yields 47. Double tap, retry or second device leaves the count at 47. No charge, hold or paid place is created. | | planned | Stage 7 |
| P02 Three branch responses | Three eligible branches publish three concrete offering plans. An invalid or out-of-zone branch cannot publish a linked proposal. Reprocessing a publication does not duplicate a proposal. | | planned | Stage 7 |
| P03 Explicit acceptance | From the TV plan, Ben selects one proposal and reviews terms. Canceling before authorization leaves him interested. Only a confirmed mobile-money payment and allocated place count toward that offering plan’s tier. | | planned | Stage 7 |
| P04 Concurrent states | Ben may be interested in the buying plan and funded in a linked offering plan. Leaving interest removes one member, preserves the original paid receipt and triggers no financial cancellation. The paid plan’s cancellation terms remain available separately. | | planned | Stage 7 |
| P05 Privacy and routing | A private TV request with a 150 000 F ceiling never leaks into a public plan. Debby’s published 110 000 F desired price is visible. Changing Mes zones leaves existing request and plan snapshots intact. | | planned | Stage 7 |
| P06 Close and historical access | A closed buyer plan blocks new joins and proposals. Existing merchant-plan receipts, fulfillment, refunds, disputes and billing history remain reachable through Mes plans or Moi. | | planned | Stage 7 |
| P07 Independent offer | A merchant with excess stock publishes a normal tiered offering independently. Only eligible, confirmed purchases lower the price. No buyer-created origin is required. | | planned | Stage 6 |

### 2.4 Acceptance tests for money and timing (spec §38)

| Test | Scenario | Tested by | Status | Notes |
|---|---|---|---|---|
| F01 | Two devices for one buyer start checkout simultaneously. → One active participation, one unresolved charge instruction and the same recoverable attempt, even with different client keys. | | planned | Stage 6; synthetic until FQ21 |
| F02 | Two different buyers compete for the final seat. → At most one active hold on that final seat. Confirmed count changes only on verified admission. No oversell. | | planned | Stage 6; synthetic until FQ21 |
| F03 | Provider authorizes. App closes before redirect. → Reopen at original attempt. A verified debit plus eligible seat confirms once. Screenshots or redirects cannot confirm. | | planned | Stage 6; synthetic until FQ21 |
| F04 | Duplicate and out-of-order callbacks arrive. → One economic posting per debit. Stale pending event cannot undo confirmed status. Conflicts query provider. | | planned | Stage 4 (inbox and journal), Stage 6 (campaign); synthetic until FQ21 |
| F05 | Hold expires. Money arrives after another buyer takes the last place. → New seat owner remains. Create full-return obligation for the late debit. | | planned | Stage 6; synthetic until FQ21 |
| F06 | Buyer cancels just before cutoff. Refund completes later. → Seat removed immediately. Provisional price may rise, at most to the accepted maximum. No final price changes. | | planned | Stage 6; synthetic until FQ21 |
| F07 | At closing N is 7, 10, 17, 19, 20, 24 or 30. → Failure at 7. Prices at successful counts are 13 500, 13 500, 13 500, 12 000, 12 000 and 10 000 F respectively. | | planned | Stage 6; synthetic until FQ21 |
| F08 | N = 30 and full. Someone cancels before close. → Reopen capacity. If no replacement, N = 29 at close and final price 12 000 F. | | planned | Stage 6; synthetic until FQ21 |
| F09 | N = 30. Compare deposit and prepaid editions. → Deposit balance 7 000 F. Prepaid refund 5 000 F and zero balance. Same final price in each edition. | | planned | Stage 6; synthetic until FQ21 |
| F10 | Pre-close reversal known before finalization vs post-close reversal. → Remove eligibility in first case. In second case open an adjustment and preserve locked price. | | planned | Stage 6; synthetic until FQ21 |
| F11 | Worker fails after committing final price and before sending refunds. → Retry uses same close ID. Reconstruct missing obligations once, then update users. | | planned | Stage 6; synthetic until FQ21 |
| F12 | Partial 5 000 F refund is in flight and merchant cannot supply. → Total actual recovery on 15 000 F product principal cannot exceed 15 000 F. Track remaining obligation until both instructions resolve. | | planned | Stage 4 (refunds), Stage 6 (campaign); synthetic until FQ21 |
| F13 | Provider statement has wrong amount or unexplained debit. → Block admission and payout for the mismatched item. Assign a case with evidence. Money actually taken remains tracked. | | planned | Stage 4; synthetic until FQ21 |
| F14 | Buyer opens dispute before settlement. The merchant later attempts release. → Affected amount stays blocked. Other purchases settle under their own rules. | | planned | Stage 4; synthetic until FQ21 |
| F15 | Unexpired hold at close. Partner evidence effective before close arrives inside/outside verification window. → Admit an otherwise eligible payment verified inside the window. Later evidence preserves the closed roster and triggers investigation and return of any unseated debit. | | planned | Stage 6; synthetic until FQ21 |
| F16 | Provider times out after refund request. Operator retries twice. → Query prior instruction, avoid duplicate credit, show pending until provider confirms, reconcile receipt and statement. | | planned | Stage 4; synthetic until FQ21 |

### 2.5 Prototype scenarios (ux §28)

| Scenario | Pass condition | Checked by | Status | Notes |
|---|---|---|---|---|
| UX01 Guest follows a shared link | Recipient sees the same live tier ladder, can name pickup branch and upfront amount, and returns to the same campaign after sign-in. Sharing alone changes neither count nor zones. | | planned | Stage 6, on store builds; the founder's field pass before the pilot |
| UX02 Private television budget | Buyer identifies the private amount. Seller sees eligible requirements and their own thread. Competitor cannot open the private offer. | | planned | Stage 2; the founder's field pass before the pilot |
| UX03 Price becomes stale | At exactly 24 hours the stale quote leaves the range. With none left, buyer can request the price without changing product or zones. | | planned | Stage 3; the founder's field pass before the pilot |
| UX04 Buying plan to offering plan | Join Debby’s group with no charge or hold. Compare three proposals, choose one, authorize mobile money. Only the chosen proposal gains one eligible confirmed purchase. | | planned | Stage 7; the founder's field pass before the pilot |
| UX05 Deposit comprehension | At 17/30 the shopper finds the 20-buyer tier at 12 000 F without another tap, then distinguishes 3 000 F now, 13 500 F provisional, 10 500 F estimated later and 12 000 F maximum later. | | planned | Stage 6; the founder's field pass before the pilot |
| UX06 App closes after payment | Reopen original attempt. Pending status contains reference, safe exit and help. No second debit action is offered while unresolved. | | planned | Stage 6; the founder's field pass before the pilot |
| UX07 Full before cutoff | Held seats and confirmed count are distinguishable. At a cancellation, the provisional tier may change. Only a final result says “Prix final”. | | planned | Stage 6; the founder's field pass before the pilot |
| UX08 Full prepayment and refund | Shopper distinguishes 0 F at pickup and 5 000 F owed back. After provider confirmation, refund receipt updates without changing final price. | | planned | Stage 6; the founder's field pass before the pilot |
| UX09 Cashier and handover | Correct branch and amount visible. Wrong code/branch cannot complete pickup. Repeat submit returns the same completed handover. | | planned | Stage 2; the founder's field pass before the pilot |
| UX10 Refund investigation | Operator traces original debit, final price and instruction. Status lookup cannot accidentally create another financial instruction. | | planned | Stage 4; the founder's field pass before the pilot |
| UX11 Accessible recovery | Complete checkout review and recovery using only assistive technology. At 200% text, all amounts, consent and actions remain accessible. | | planned | Every stage; the pass in Stage 8; the founder's field pass before the pilot |
| UX12 Low-data continuity | With slow data, browse text before large photos. With no connection, preserve draft and show the last sync. Reconnect and refresh before committing. | | planned | Stage 2; the pass in Stage 8; the founder's field pass before the pilot |
| UX13 Branch pickup demand | Debby selects Pissy and Gounghin on Ben’s TV plan. The Ouaga 2000 merchant sees 19 of 47. Dismiss keeps 19. Explicit acceptance yields 20 of 47. Verify the buyer’s defaults and paid count. | | planned | Stage 7; the founder's field pass before the pilot |

### 2.6 Spec sections with code

Add a row per section as its code lands: "spec §6 Le Prix du Jour", "spec §12 Closing without repricing", "ux §11 Campaign detail and checkout", and so on, with the modules, the tests and the status.

| Section | Code | Tests | Status | Notes |
|---|---|---|---|---|
| ux §23 French copy and status rules; brand p4 | `packages/domain/src/copy/` (the copy lint, ADR-028) | `packages/domain/src/copy/*.test.ts`: the section's own strings pass | built | Slice 3 |
| spec §28 API contracts for everyday shopping; `docs/TECH-DESIGN.md` sections 6 and 7 | `packages/contracts/` (ADR-031): Stage 0's and Stage 1's 52 operations, `openapi.json`, the Prism mock; the API builds 10 of them by slice 6 (`services/api/src/routes.ts` `HANDLERS`: health, the six sign-in steps, `GET` and `PATCH /v1/me`, the Studio overview) | `packages/contracts/src/contract.test.ts` (389), `src/mock.test.ts` (35); `tests/src/identity/`; the privacy matrix | tested | Slice 4, and Studio's sign-in (PR #9); the API's routes register them from slice 5; Stage 0's built in slice 6 |
| ux §27 Studio and public screens (S01); spec §19, §32 (Studio's sign-in with a second factor) | `apps/studio/app/connexion/` (`actions.ts`, `forms.tsx`, `page.tsx`), `apps/studio/app/(studio)/` (`page.tsx`, `layout.tsx`, `actions.ts`), `apps/studio/app/deconnexion/route.ts`, `apps/studio/app/icons.tsx`, `apps/studio/proxy.ts`, `apps/studio/src/` (`steps.ts`, `sign-out.ts`, `config.ts`, `cookies.ts`, `session.ts`) | `apps/studio/e2e/signin.spec.ts` (27), `e2e/overview.spec.ts` (17), `src/units.test.ts` (29) | tested | Slice 9 (web), then `web/st0-studio-frames`, against the contract's mock; built from handoff 1's F46 and F47, S01 / Connexion's other steps from their pattern (`design/reference/INVENTORY.md`); `dev` once slices 6 and 8b land |
| spec §21 Sharing, notifications and public web (the site's shell) | `apps/site/` (`app/`, `proxy.ts`, `src/headers.ts`) | `apps/site/e2e/site.spec.ts` (5) | built | Slice 9 (web): the placeholder home and the legal pages' places (FQ22, FQ28); W01, W03 and W04 come in Stage 7 |
| spec §26 Data model for commerce (geography and identity) | `db/migrations/0001` to `0004` (`0004_sign_in.sql`: codes, limits, sessions, Studio roles and second factor), `db/bootstrap.sql`, `services/api/src/db/migrate.ts` | `tests/src/db/` (`bootstrap`, `closed`, `migrations`, `identity`, `clock`: 38) | tested | Slice 5; the sign-in's tables in slice 6; the rest of the model from Stage 1 |
| spec §32 Access control, privacy and account recovery (the authorization module, the privacy matrix, sign-in, sessions, limits, staff MFA) | `services/api/src/authz/` (`decide.ts`, `projections.ts`), `services/api/src/auth/`, `services/api/src/ops/staff.ts`, `tests/src/privacy/` | `services/api/src/authz/decide.test.ts` (17); `services/api/src/auth/*.test.ts` (totp, tokens, config, seal, sms); `tests/src/identity/` (54); `tests/src/privacy/` (`matrix`, `harness`, `scanner`: 28) | tested | Slice 5; sign-in, sessions, limits and Studio's second factor in slice 6; account recovery flows with Stage 2's support cases |
| Brand tokens (brand p3; `design/reference/brand/tokens/mon_bro.json`) | `packages/design-tokens/` (`src/render.ts`, `generated/tokens.ts`, `generated/tokens.css`) | `packages/design-tokens/src/tokens.test.ts`: every value equals the JSON and the founder's `mon_bro.css` | tested | Slice 3 |

---

## 3. Log

Newest first within each section. One entry per commit, written in that commit, with every field filled; write "None" where a field has nothing. A commit can't name its own hash, so the entry doesn't. On `main`, an entry's changes are in its PR's squash commit (`git log -- docs/JOURNAL.md`), and the PR's own commits can be fetched with `git fetch origin pull/<n>/head`. The `ci` guard checks each new entry's heading and fields. Template:

```
#### <YYYY-MM-DD> <HH:MM> UTC · <lane: shared, api, app or web> · <branch> · PR #<n>, or PR none
**Did:** what changed, by path, and the spec sections and invariants it implements.
**Why:** the slice, finding or request it serves.
**Verified:** each command you ran and what it showed: test names and counts, exit codes, evidence paths on the evidence branch.
**Not verified:** what you couldn't check, why, and who can (the founder on his phone, say). "None" only if everything was checked.
**Decisions and questions:** new or changed rows in DECISIONS, QUESTIONS or LIMITATIONS, or "None".
**Next:** the single next step, exactly: the command to run or the file to open, and what done looks like.
```

### 3.1 Shared and Stage 0

#### 2026-12-07 04:25 UTC · shared · api/st0-contract · PR #6
**Did:** Fixed or answered PR #6's three reviews. Studio: each operation names its roles (`studioRoles`, `x-studio-roles`; spec §32), the geography's and the switches' change histories (S14), each change names its operator, previews belong to their operator, the document read URL answers 200 without a key, documents name their kind and branch, proposals carry photos (S02). Feature switches by locality, zone, merchant or branch (MILESTONES, Stage 1). Stock: every movement carries four deltas, `version_after` and who recorded it; a count requires `expected_version`, a queued movement may send it; merges move units through `merge_out` and `merge_in` (T22). Sign-in: limits per number, installation and account; Studio sessions last 12 hours; enrolment's `server_time`. An invitation carries no name (T21). Upload tickets carry their headers; idempotency is per caller; body ids answer NOT_FOUND; open and closed schema pairs; one-line names, multi-line notes. Plan updated.
**Why:** `docs/GITHUB.md` step 3: every finding fixed or answered before the founder is asked.
**Verified:** `pnpm -r run test`: contracts 416 (385 contract, 31 mock), domain 196, design-tokens 14. `pnpm lint`, `typecheck`, `format:check`, `lint:copy` (1 string file, 0 findings; the 03:55 entry's "2 string files" was wrong): clean. `ci_steps.py openapi`: up to date. Mutations: a name on an invited grant and a closed answer schema each fail the new tests.
**Not verified:** `ci` on this commit: quoted in the PR.
**Decisions and questions:** Answered in the PR, not built: pooled's breakdown (Stage 4), merges against quotes (Stage 2), Studio role grants through `ops` (slices 6, 8b), scheduled switches and network switches (Stage 4, the partner), discrepancies against promises (Stage 2). No new ADR or FQ.
**Next:** When `ci` is green, fill PR #6's Review section; tell the founder it's ready, naming the head.

#### 2026-12-07 03:55 UTC · shared · api/st0-contract · PR none
**Did:** Slice 4, the contract and its mock (`docs/plans/stage-0-contract.md`; ADR-031):
- `packages/contracts`: TypeBox 1.4.8 schemas (`src/common.ts`, `errors.ts`, `schemas/`), 50 operations declared as data (`src/operations/`), `src/registry.ts`, `document.ts`, `render.ts`, `strict.ts`, `scripts/openapi.ts`; `openapi.json` written and committed; the errors' French messages in `strings/shared.errors.json`; the specs' fixtures (`src/fixtures/`).
- Prism 5.16.0 as a development dependency (`mock` script); `@scarf/scarf`'s install script denied in `pnpm-workspace.yaml`; `openapi.json` in `.prettierignore`.
- ADR-031; two `docs/LIMITATIONS.md` rows; the plan; the journal's §0.3, §0.7, §0.8, audit map and state; `docs/PROGRESS.md`.
Spec §2, §9, §18, §19, §26, §28, §32; T7, T9, T13, T14, T54, T60.
**Why:** `docs/plans/stage-0.md`, slice 4: the contract is the seam, and the web thread starts when it merges.
**Verified:** `pnpm -r run test`: contracts 346 (317 contract, 29 against the running mock), domain 196, design-tokens 14, all pass. `pnpm lint`, `typecheck`, `format:check`, `lint:copy` (2 string files, 0 findings): clean. `python3 tools/ci/ci_steps.py openapi`: "openapi.json is up to date". `ci_steps.py audit`: passes, no production advisory. Mutations checked: an unused named schema and an open request body each fail the tests.
**Not verified:** `ci` on this commit: quoted in the PR. The API itself (slice 5).
**Decisions and questions:** ADR-031. LIMITATIONS: the `@scarf/scarf` denial; Prism's development advisories. The plan's "Choices made in this first form" (six-digit codes, grants, capabilities, a branch keeps its zone) are reversible and listed for the review. No new FQ.
**Next:** Push `api/st0-contract`; when `ci` is green, open the PR, assign it, run the fresh-subagent review.

#### 2026-12-07 01:21 UTC · shared · api/st0-fq27-names · PR #5
**Did:** Opened PR #5 from the template, with its review and checks filled in, and assigned it to the founder. This commit puts its number in the §4.1 row and in §1.1.
**Why:** `docs/JOURNAL.md` section 4: a PR's row carries its number.
**Verified:** `ci` run 47728235371 on `6b07edd`: every job green. `journal_check.py --branch` and `--all`: exit 0.
**Not verified:** `ci` on this commit: quoted in the thread.
**Decisions and questions:** None.
**Next:** Tell the founder PR #5 is ready at this commit's head; when he approves it in the api thread, squash-merge it at that head.

#### 2026-12-07 01:18 UTC · shared · api/st0-fq27-names · PR none
**Did:** Recorded the branch's independent review (a fresh subagent, `docs/GITHUB.md` step 3): the code is right; 3 should-fix and 6 nits, all in the records. Fixed:
- KD15 named only M04. I opened all 28 renders and both foundation pictures: eleven renders and the cover write the names in lower case. KD15 lists them; each of those states cites KD15; B15 / Plans d'achat, B17 / Acompte / Consentement accepté, B32 / Publier and both M23 states become `render · differs`. The counts are now 9 render, 19 render · differs (`INVENTORY.md`, §1.3). This corrects the previous entry, which said KD15 was the M04 render's.
- Handoff 0's brief, not yet sent, asked for the specs' exact strings, so Claude Design would bring the lower case back: its rules now ask for the capitals, and item 3b reads "Prix du Jour".
- The build spec (§3, §18) and T53 also write the names in lower case: ADR-030, FQ27, §0.8 and the plan now say the answer overrides them too.
- Nits: the plan's garbled T58 sentence; the founder's words no longer misquoted (he wrote "capitilise it"); "Créer un plan d’achat" added to ADR-030 and FQ27; a pointer in `docs/plans/stage-0-workspace.md`; "bons plans" described as the code enforces it (either case mid-sentence, the tab's name included), with a test; the spec-strings test block retitled.
**Why:** `docs/GITHUB.md`, steps 4 and 5.
**Verified:** `pnpm -r run test`: 196 and 14 tests pass; `pnpm lint`, `typecheck`, `format:check` and `lint:copy` clean; `journal_check.py --branch` and `--all`: exit 0. Each render read by eye.
**Not verified:** `ci` on this commit: quoted in the PR.
**Decisions and questions:** ADR-030 and FQ27 widened to the build spec and T53; KD15 widened.
**Next:** Wait for `ci`, open the PR, tell the founder.

#### 2026-12-07 01:10 UTC · shared · api/st0-fq27-names · PR none
**Did:** Merged PR #4 at the head the founder approved (`2dc3274`, squash `1907ee1`; `ci` run 47726882882 green on `main`). Then applied the founder's answer to FQ27 ("capitalise it", in the api thread at 01:06 UTC):
- `packages/domain/src/copy/rules.ts`: the exact forms of "Plan d’achat", "Plan d’offre" and "Prix du Jour" are only the capitalised ones; "bons plans" keeps sentence case.
- `rules.test.ts`: the UI/UX spec's lower-case strings (M04, B15, B32, ux §15) now each fail with one `product-name` finding, and pass capitalised, for buyers and shops.
- ADR-030 (reserved through the coordinator) records the answer; ADR-028 points to it; FQ27 moves to "Decided"; `design/reference/INVENTORY.md` gains KD15 (the M04 render's lower case); §0.7, §0.8 and the T47 audit row updated; `docs/plans/stage-0-fq27-names.md` is the plan.
**Why:** The founder's answer to FQ27 (T47; ADR-017: his later explicit decision beats the UI/UX spec's strings).
**Verified:** `pnpm -r run test`: 196 and 14 tests pass; `pnpm lint`, `typecheck`, `format:check` and `lint:copy` clean; `journal_check.py --branch` and `--all`: exit 0. The M04 render (`design/reference/ux-v1/M04-tableau-de-bord.png`) opened: it shows "Créer un plan d’offre" and "Confirmer mes prix du jour".
**Not verified:** `ci` on this branch: quoted in the PR.
**Decisions and questions:** ADR-030 added; FQ27 decided; ADR-028 amended; KD15 added.
**Next:** Open the PR from `.github/pull_request_template.md`, wait for `ci`, run a fresh subagent's review.

#### 2026-12-07 01:03 UTC · shared · api/st0-workspace · PR #4
**Did:** Recorded PR #4's second review, a fresh subagent's read of the first review's fixes (`a6d6027`): 1 must-fix, 2 should-fix and 6 nits. Fixed in `packages/domain/src/copy/rules.ts`:
- Must-fix: "tu participes" was exempt after any word ending in "si" or "que" ("Ainsi tu participes", "Puisque tu participes"). Now only after the whole words "si", "quand" or "lorsque".
- "Trouve-moi ça" is found with any join between "moi" and "ça" ("Trouve-moi-ça", "Trouve-moiça").
- FQ27's lower-case names pass only mid-sentence: at the start of a string, a line or a sentence they take their capital (`productNames`, `SENTENCE_START`).
- Nits fixed: the possessive "tien(ne)(s)" is read only after "le", "la" or "les", so the verb tenir passes in pro copy; names joined by an en dash, em dash or minus sign are found; `mailto:` and `tel:` links are set aside; "Ta place a été confirmée" and "Remboursement effectué" are status words; a `Strings/` folder is read (`strings.ts` `isStringFile`) and fails as an unknown audience.
- Answered: "francs" alone, not "franc", is flagged, on purpose ("Un accueil franc"); a figure or placeholder followed by "franc" still fails. Other rewordings of a status remain possible; the status keys and review catch those.
- ADR-028, FQ27 and `docs/plans/stage-0-workspace.md` say what changed.
**Why:** `docs/GITHUB.md`, steps 4 and 5.
**Verified:** `pnpm -r run test`: 190 and 14 tests pass (24 new in `rules.test.ts` and `strings.test.ts`); `pnpm lint`, `typecheck`, `format:check` and `lint:copy` clean. `ci` run 47725360928 on `a6d6027`: every job green. `journal_check.py --branch` and `--all`: exit 0.
**Not verified:** `ci` on this commit: quoted in PR #4.
**Decisions and questions:** ADR-028 and FQ27's default amended (lower case mid-sentence only; links with `mailto:` and `tel:`).
**Next:** The founder approves PR #4 in the api thread; then squash-merge it at the approved head.

#### 2026-12-07 00:53 UTC · shared · api/st0-workspace · PR #4
**Did:** Opened PR #4 and recorded its independent review (a fresh subagent, per `docs/GITHUB.md` step 3): 1 must-fix, 7 should-fix and 6 nits.
- Fixed (must-fix): the product-name rule refused the UI/UX spec's own lower-case strings ("Créer un plan d’offre", "Confirmer mes prix du jour"). The sources disagree, so FQ27 asks the founder (reserved through the coordinator); its default accepts those forms. The strings are in `rules.test.ts`.
- Fixed in `packages/domain/src/copy/`: any file in a `strings/` folder, at any depth, is read or fails; status words match across any spacing, in any case, in NFC, with "Ta participation est confirmée" and "Ton remboursement a été confirmé" added; the amount rule takes "f", "fr", "Frs" and a placeholder before a franc sign; only a link with a scheme is set aside; "vôtre", "tien(ne)(s)", "Bon plan du jour", "Force-du-Nombre", other apostrophes and hyphens; letter edges for "CFA"; the path printed once.
- Credited Tadayo (`9e4fda0`) in `eslint.config.js`, `.prettierignore`, `cli.ts` and ADR-028 and ADR-029. Google Play's Expo Go marked open in `docs/plans/stage-0.md`, with an optional step for the founder (section 5, item 9).
- Answered: the copy-in-components lint is the app and web threads' slice 9; the coordinator puts it in their briefs. The 00:37 entry ran past 300 words; this one doesn't.
**Why:** `docs/GITHUB.md`, steps 4 and 5.
**Verified:** `pnpm -r run test`: 166 and 14 tests pass; `pnpm lint`, `typecheck`, `format:check` and `lint:copy` clean. `ci` run 47723602249 on `2ba7b63`: every job green. `journal_check.py --branch` and `--all`: exit 0.
**Not verified:** `ci` on this commit: quoted in PR #4.
**Decisions and questions:** FQ27 added with its default; ADR-028 and ADR-029 amended.
**Next:** The founder approves PR #4 in the api thread; then squash-merge it at the approved head.

#### 2026-12-07 00:37 UTC · shared · api/st0-workspace · PR none
**Did:** Stage 0's slice 3 (`docs/plans/stage-0-workspace.md`):
- The pnpm workspace: `package.json` (pnpm 12.26.0, Node 26, root scripts `lint`, `typecheck`, `format:check`, `lint:copy`), `pnpm-workspace.yaml` (`packages/*`), `pnpm-lock.yaml` (pnpm's tarballs pinned), `.nvmrc`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`. ADR-029 records the tools.
- `packages/design-tokens`: `src/render.ts` checks the founder's JSON and renders `generated/tokens.ts` and `generated/tokens.css` (`tokens:generate`); `src/tokens.test.ts`.
- The copy lint, `packages/domain/src/copy/` (`strings.ts`, `rules.ts`, `cli.ts`, `index.ts`) with its tests. ADR-028 defines string files.
- Recorded: PR #3's merge through REST and the founder's required `ci` check; Expo SDK 58; `docs/plans/stage-0.md` (the SDK pin, the REST-dispatch check moved to slice 7, slice 10b); `docs/PROGRESS.md`; three `docs/LIMITATIONS.md` changes; section 0, the audit map (T47, T48, T62, section 2.6), section 1.1.
**Why:** `docs/plans/stage-0.md`, slice 3; `docs/MILESTONES.md`, Stage 0, "The repository" and "The design tokens".
**Verified:**
- `pnpm -r run test`: `@monbro/domain` 125 tests, `@monbro/design-tokens` 14 tests, all passing. `pnpm lint`, `pnpm typecheck`, `pnpm format:check`: clean. `pnpm lint:copy`: 0 string files, 0 findings.
- Through `ci`'s own steps in the session: `setup-pnpm` packed and installed pnpm 12.26.0 from the lockfile's hashes; `install`, `lint`, `typecheck`, `format`, `copy-lint`, `unit` and `audit` (0 advisories) passed for real; `openapi`, `app`, `web`, `web-smoke`, `db-tests` and `privacy` passed empty naming their slices; `ratchet` passed (3 targets here, 0 on `main`).
- `python3 -I tools/ci/ci_steps_test.py`: OK, 2 skipped (the live Postgres tests); the repository-lockfile test now runs.
- `gh api repos/beurni2/Mon-bro/rules/branches/main` lists `required_status_checks` with `ci` (read 2026-12-07 00:27 UTC). `ci` on `main` at `f1a4c4e`: run 47721763116, green.
- `python3 tools/ci/journal_check.py --branch` and `--all`: exit 0.
**Not verified:** `ci` on GitHub for this branch: read after the push, recorded in the review's entry. Google Play's Expo Go version (the host doesn't resolve here). The copy lint against real string files: none exist until slice 9.
**Decisions and questions:** ADR-028 and ADR-029 (numbers reserved through the coordinator), both decided. `docs/LIMITATIONS.md`: the workflow-merge row confirmed, the App Store Expo Go row resolved, two rows added (`play.google.com`, typescript-eslint's TypeScript range). No FQ.
**Next:** Push `api/st0-workspace`, read `ci`, open the PR and run its review (section 1.1, step 1). Done when the PR says it's ready for the founder.

#### 2026-12-07 00:17 UTC · shared · api/st0-ci · PR #3
**Did:** Opened PR #3 and recorded its independent review (a fresh subagent given the diff, the rulebook, the plan and the journal, per `docs/GITHUB.md` step 3): no must-fix, 5 should-fix and 7 nits, all fixed or answered.
- `tools/ci/ci_steps.py`: `REQUIRED_IN`, so that once every target is required, `app` needs `apps/mobile`'s script, and `web` and `web-smoke` need both `apps/site`'s and `apps/studio`'s, as `docs/TECH-DESIGN.md` section 10 asks (should-fix 3); a `pnpm-workspace.yaml` matching no package now fails (3); the copy lint runs the root script `lint:copy`, the plan's name (2); Tadayo's reading of pnpm 12.16.1 attributed.
- Tests: `RequiredPackagesTest`; `WorkflowTest`'s `test_every_step_runs_in_ci_once_and_ratchet_through_guards` and `test_every_action_is_pinned_to_a_commit`; `WorkspaceTest`'s `test_a_workspace_matching_no_package_fails_loudly`; the repository-lockfile test can't skip once targets are required; fixtures at pnpm 12.26.0; branch names `api/st0-*`.
- Section 1.1's Next: step 4 schedules `REQUIRE_TARGETS = True` (1), with the slice 5 note on `DATABASE_ADMIN_URL` and the REST-dispatch check moved to slice 7 (nits). `docs/LIMITATIONS.md`: the workflow-push row confirmed for a push.
- Corrected here: the 00:02 entry's "twelve pnpm-backed steps" is fourteen (twelve in `node`, `db-tests` and `privacy` in `postgres`), and its Verified left out the workflow linters (5), listed below.
**Why:** `docs/GITHUB.md`, steps 2 to 5.
**Verified:**
- `ci` run 47719794710 on `b8be154`: every job green; its logs show `node: v26.13.1`, `db-check: Postgres 170011`, guard 1 and the ratchet passing, and the gated steps passing empty.
- Before the push: `actionlint` 1.7.12, `yamllint` 1.38.0 with `.yamllint.yaml`, and `zizmor` 1.33.1 (offline) on `ci.yml`: no findings.
- `python3 -I tools/ci/ci_steps_test.py`: 125 tests OK, 5 skipped. With `REQUIRED_IN`'s check and the no-match error taken out, three of the new tests fail. `python3 tools/ci/ci_steps.py tools-tests`: OK.
- Supabase's Postgres major (4), read today: "Self-hosted Supabase ships with Postgres 17 by default" (supabase.com/docs/guides/self-hosting/postgres-upgrade-17), and the platform's upgrade guide names 15 to 17 as the upgrade. No page states a new hosted project's major, so 17 stands.
- `python3 tools/ci/journal_check.py --branch` and `--all`: exit 0.
**Not verified:** A new hosted Supabase project's major: `monbro-dev` shows it, before slice 5 (plan, section 5). `ci` on this commit: quoted in PR #3.
**Decisions and questions:** None in DECISIONS or QUESTIONS. LIMITATIONS: the workflow-push row.
**Next:** The founder approves PR #3 in the api thread; then squash-merge it at the approved head (section 1.1, step 1).

#### 2026-12-07 00:02 UTC · shared · api/st0-ci · PR none
**Did:** Stage 0's slice 2, a CI-configuration PR (T58):
- `.github/workflows/ci.yml`: jobs `node`, `postgres` (a Postgres 17.11 service made like Supabase's), `tools`, `guards` and the final `ci`, each step calling `tools/ci/ci_steps.py`; actions pinned to commit SHAs (checkout v7.0.1, setup-node v7.2.0, both read with `git ls-remote` today); Node 26; least-privilege permissions; no secrets.
- `tools/ci/ci_steps.py` and `ci_steps_test.py`, `ci_config_guard.py` and its test, and `toolchain.py`, adapted from Tadayo's (`beurni2/tadayo` at `9e4fda0`, ADR-018): Swift removed; Mon Bro's targets (`unit`, `openapi`, `db-bootstrap`, `db-tests`, `privacy`, `app`, `web`, `web-smoke`) and the root `package.json` as `install`'s target, which gates every pnpm step while the workspace is absent; `monbro_app`; a new Node check (`node_problem`: the runner's `node` and `.nvmrc` must be `toolchain.NODE_MAJOR`, 26); `REQUIRE_TARGETS` False until slice 9; new tests `WorkspaceGateTest` and `NodePinTest`.
- The `evidence` branch, an orphan holding `README.md` (`3decbde`).
- Audit row T58; section 1.1; two `docs/LIMITATIONS.md` rows.
**Why:** `docs/plans/stage-0.md`, slice 2; `docs/TECH-DESIGN.md` section 10.
**Verified:**
- `python3 -I tools/ci/ci_steps_test.py`: 118 tests, OK, 5 skipped (2 need the pinned pnpm, 1 the workspace, 2 a live Postgres). `CI_STEPS_LIVE_POSTGRES=1 … SupabaseSqlLiveTest` against a local server made like `ci`'s (PostgreSQL 16.15, `initdb --username=supabase_admin`): 2 tests, OK.
- `python3 tools/ci/ci_steps.py tools-tests`: all four `tools/ci/*_test.py` OK.
- Each step run in the session on this branch: the twelve pnpm-backed steps pass empty naming "the root workspace (package.json)"; `db-bootstrap` made Supabase's roles and passed empty on `db/bootstrap.sql`; `db-check` failed as designed on 16 ("not 17"); `ratchet` passed (0 targets on `main`).
- `python3 tools/ci/journal_check.py --branch` and `--all`: exit 0.
**Not verified:** `ci` on GitHub: it runs on this branch's first push, recorded in the review's entry. The Postgres image's digest couldn't be re-read here (Docker Hub answered 429); it is the one Tadayo's `ci` runs green. `ci_steps.py`'s pnpm checks against a real workspace: slice 3.
**Decisions and questions:** `docs/LIMITATIONS.md`: Docker Hub's 429 here, and the ruleset's extra-approval setting not blocking PR #2's merge. None in DECISIONS or QUESTIONS. `docs/PROGRESS.md` waits for slice 3: guard 1 lets a CI-configuration PR change only the three logs.
**Next:** Push `api/st0-ci` and read `ci`'s first run; then open the PR and run its review. Done when the PR says it's ready for the founder.

#### 2026-12-06 23:37 UTC · shared · api/st0-plan · PR #2
**Did:** Recorded PR #2's independent review (a fresh subagent given the diff, the rulebook and the journal, per `docs/GITHUB.md` step 3): 8 should-fix findings and 5 nits, all fixed or answered.
- Fixed in `docs/plans/stage-0.md`: the SDK pin now names both stores and how they're weighed (1); the Postgres major is pinned in slice 2 from Supabase's documentation and confirmed on `monbro-dev`, now asked before slice 5 (2); a deploy token per app, as `docs/TECH-DESIGN.md` section 11 says, with the apps' creation settled in slice 8b (3); the `dev` environment limited to `main` (4); the Fly secrets named, including `DEV_TEST_CODES`, with the signing and TOTP keys generated inside `ops` (5); risk R8, the ruleset's `require_extra_approval_for_unattributed_changes` (8); the copy lint placed in `packages/domain` (12); "S01 / Connexion / 390" dropped, since the naming rule has only `/ 320` and `/ 200 %` (11a); ux §01 to §05 and §24 to §27 cited (11b); B04's states start from handoff 0's "B04 / Entrée" (11c); the branch `app/st0-handoff-1` named (11d); section 5's heading (13).
- Fixed elsewhere: ADR-027 now says `app-release` uses the bundle id from Stage 0 (6); section 1.3's design line names handoff 1 as written (7); section 0.7's answers and defaults ranges (9); `docs/QUESTIONS.md`'s blank line and the LIMITATIONS row's status (13).
- Answered (10): the 23:50 entry's time is later than its commit (23:28), and "23:2x" for PR #1's merge is 23:23; the log is append-only, so this entry records it, and section 1.1 now says 23:23. The 23:50 entry's "exact steps and secret names" overstated section 5, which this commit completes.
**Why:** `docs/GITHUB.md`, steps 3 to 5.
**Verified:**
- A script: all 56 states and 5 narrow or large-text frames in handoff 1 exist in `design/reference/INVENTORY.md`.
- `python3 tools/ci/journal_check.py --branch` and `--all`: exit 0.
**Not verified:** As in the 23:50 entry: the App Store's Expo Go version, and Fly's steps for creating apps from a phone (slice 8b checks Fly's documentation).
**Decisions and questions:** Risk R8 added to the plan. No new ADR or FQ.
**Next:** The founder approves PR #2 in the api thread; then squash-merge it at the approved head (section 1.1, "Next, in order", step 1).

#### 2026-12-06 23:50 UTC · shared · api/st0-plan · PR none
**Did:** Wrote the Stage 0 plan, `docs/plans/stage-0.md`: the pins read today, the environment checks done and open, the slices in order with their branches, lanes, freezes, needs and "done when", seven risks, the founder's items by slice with exact steps and secret names, and design handoff 1's brief (56 states and 6 narrow or large-text frames for Stage 0 and Stage 1, in one block to paste). It gives SP2 to the app thread. Recorded the founder's answer to FQ16 (`com.monbro.app`, given in the api thread on 6 December 2026) in `docs/QUESTIONS.md` and as ADR-027 in `docs/DECISIONS.md`, with ADR-027 reserved through the coordinator. Added two `docs/LIMITATIONS.md` rows (rulesets readable, a ruleset with no target; the App Store's Expo Go unconfirmed). Updated section 0.7 for ADR-027 and FQ16, and rewrote section 1.1 and `docs/PROGRESS.md`'s shared section.
**Why:** Section 1.1's "Next, in order", step 2, as PR #1 left it: the Stage 0 plan as PR #2, with handoff 1's brief (`docs/DESIGN-HANDOFF.md`, "When to write a handoff").
**Verified:**
- `gh api repos/beurni2/Mon-bro/rulesets/28895005`: enforcement active, rules deletion, non_fast_forward and pull_request (0 approvals), no bypass actors, `conditions.ref_name.include` empty; `gh api repos/beurni2/Mon-bro/rules/branches/main`: `[]`.
- `curl -s https://registry.npmjs.org/expo`: latest 58.1.1, 58.0.0 published 2026-09-29; react-native latest 0.88.1, next 16.5.0, fastify 5.12.8.
- expo.dev/go lists only SDK 58 and links Expo Go APKs up to 58.0.6; Expo's changelog of May 2026 says SDK 54 stayed on both stores while SDK 55 awaited Apple. `apps.apple.com` and `itunes.apple.com` were refused by the proxy.
- Every screen id and state title in handoff 1's brief exists in `design/reference/INVENTORY.md`, and every spec section it cites exists in the build spec's and UI/UX spec's headings.
- `python3 tools/ci/journal_check.py --branch` and `--all`: exit 0.
**Not verified:** Which SDK the App Store's Expo Go runs today: the founder reads it on his iPhone (plan, section 5, item 1). The secret names for slice 8b are proposals, confirmed in that slice's PR. Workflow dispatch through REST, the hook and CodeRabbit's switch stay open, as the plan's section 2 says.
**Decisions and questions:** ADR-027 (the bundle id and package). FQ16 moved to "Decided" in `docs/QUESTIONS.md`. `docs/LIMITATIONS.md`: two 2026-12-06 rows. The plan gives spike SP2 to the app thread, which `docs/MILESTONES.md`, "Lanes", allows the plan to do.
**Next:** Open PR #2 from `api/st0-plan` and run its independent review (`docs/GITHUB.md`, step 3). Done when its "Ready for the founder" section is filled in.

#### 2026-12-06 21:40 UTC · shared · api/st0-unpack · PR #1
**Did:** Recorded PR #1's independent review (a fresh subagent, given the diff, the rulebook and the journal, per `docs/GITHUB.md` step 3) and fixed its findings:
1. Should fix, fixed: the 2026-12-06 Node row of `docs/LIMITATIONS.md` and section 1.1's Node command said the image has no nvm. It has nvm 0.39.7 at `/opt/nvm`, behind a lazy stub in `/etc/profile.d/nvm.sh`, and Node 24 at `/opt/node24`; the row now confirms Tadayo's, and the command uses `/opt/nvm`.
2. Nit, fixed: the PostgreSQL row's evidence named `postgres --version`, which isn't on the path; it now names `psql --version` and `/usr/lib/postgresql/16/bin/postgres --version`.
3. Nit, answered: the 21:20 entry's heading, section 1.1 and PR #1's row named "PR #1" before GitHub gave the number, where the rules ask for `PR none` and `to open`; and its time was a few minutes later than its commit. The number proved right, and the log is append-only, so this entry records it.
4. Nit, fixed: section 1.1 and `docs/PROGRESS.md` put "public or private" to the founder as an open question that isn't in `docs/QUESTIONS.md`. The repository is public, the guide's recommendation, so it's now stated as a fact, not a question. `docs/PROGRESS.md` named the bundle id twice; once now. The 21:20 entry didn't verify the Expo version section 1.1 cites; this entry does.
The reviewer also noted that the zip went straight to `main`, against `CLAUDE.md`'s "Never push to `main`": the repository was empty, so no PR was possible, and the founder asked for it in the api thread.
**Why:** `docs/GITHUB.md`, steps 3 to 5.
**Verified:**
- `export NVM_DIR=/opt/nvm; . /opt/nvm/nvm.sh && nvm install 26`: Node 26.14.0 at `/opt/nvm/versions/node/v26.14.0/bin/node`. `/opt/node24/bin/node -v`: v24.22.3.
- `curl -s https://registry.npmjs.org/expo/latest`: version 58.1.1 on 2026-12-06.
- The reviewer's own runs: the tree matches the zip in all 151 files and modes apart from `docs/JOURNAL.md`, `docs/LIMITATIONS.md` and `docs/PROGRESS.md`; nothing under `.github/`, `.claude/`, `tools/ci/` or `.yamllint.yaml` differs from the pack.
- `python3 tools/ci/journal_check.py --branch` and `--all`: exit 0.
**Not verified:** As in the 21:20 entry: workflow dispatch, the hook and CodeRabbit's switch, and the stores' Expo Go SDK.
**Decisions and questions:** `docs/LIMITATIONS.md`: the 2026-12-06 Node and PostgreSQL rows corrected. None in DECISIONS or QUESTIONS.
**Next:** The founder approves PR #1 in the api thread; then squash-merge it at the approved head (section 1.1, "Next, in order", step 1).

#### 2026-12-06 21:20 UTC · shared · api/st0-unpack · PR #1
**Did:** Unpacked the starter pack on `api/st0-unpack` (`unzip -o -q mon-bro-starter-pack.zip && git rm -q mon-bro-starter-pack.zip`), so the branch holds the pack's 151 files and no zip. Before that, at the founder's request in the api thread, committed `mon-bro-starter-pack.zip` alone as `main`'s first commit, since the repository was empty. Ran Stage 0's environment checks (`docs/MILESTONES.md`, Stage 0, "Confirm the environment") and recorded them as 2026-12-06 rows in `docs/LIMITATIONS.md`. Rewrote section 1.1 and `docs/PROGRESS.md`'s shared section; added PR #1's row to section 4.1.
**Why:** Stage 0's slice 1, step 1 of section 1.1's "Next, in order" as the handoff left it.
**Verified:**
- `(cd docs/reference/v1-handoff && sha256sum -c --ignore-missing ../MANIFEST-v1-handoff.sha256)`: 45 files OK, none failed; the manifest's other 2 lines are the left-out `.docx` files.
- `python3 tools/ci/journal_check_test.py`: 30 tests, OK. `python3 tools/ci/journal_hook_test.py`: 6 tests, OK.
- `python3 tools/ci/journal_check.py --branch` and `--all`: exit 0.
- The zip held only plain files and folders: no links, no absolute paths, no `..`, no `.git`.
- The environment checks: every host on `docs/TECH-DESIGN.md` section 11's list answered through the proxy, with `docs.fly.io` and `supabase.com/docs`; `dockerd` started by hand and pulled `postgres:17-alpine`; `nvm install 26` gave Node 26.14.0; corepack gave pnpm 12.26.0; GraphQL refused; reading branch protection refused (403), and writing it refused both as branch protection and as a ruleset.
**Not verified:** Starting a workflow through REST: there is no workflow yet (the dispatch call reached GitHub and answered 404), so slice 2 checks it. The journal hook and CodeRabbit's switch: this session started before PR #1 merges, so neither is loaded here; the first session after the merge checks them. The Expo SDK against the stores' Expo Go: the Stage 0 plan checks it on the day.
**Decisions and questions:** `docs/LIMITATIONS.md`: 2026-12-06 rows for the protection settings, the hosts, Docker, Node 26, the session's PostgreSQL 16, and the confirmed GraphQL refusal. None in DECISIONS or QUESTIONS.
**Next:** Run PR #1's independent review (`docs/GITHUB.md`, step 3) and record it in a commit. Done when PR #1's "Ready for the founder" section is filled in.

#### 2026-12-05 · handoff · starter-pack · PR none
**Did:** Wrote the starter pack for `beurni2/Mon-bro`, from the founder's three specifications, his V1 handoff bundle of 5 December 2026, and his answers of 2 December. He renamed the product twice before anything reached the repository, from Faso Bro to Allo Bro on 3 December and to Mon Bro on 5 December, so nothing here uses the earlier names but the records of the changes (`docs/reference/README.md`, FQ3):
- the sources: the build spec (`docs/mon-bro-build-spec-v1.md`, his own Markdown edition with only the wordmark's image path changed), the UI/UX spec (`docs/mon-bro-uiux-spec-v1.md`, converted from his Word file with pandoc), and the brand guide (`docs/mon-bro-brand-guide-v1.md`, transcribed). His bundle as delivered is in `docs/reference/v1-handoff/` with `docs/reference/MANIFEST-v1-handoff.sha256`, without its two `.docx` files; the UI/UX spec's 31 pictures are in `design/reference/ux-v1/` and his brand files in `design/reference/brand/`;
- the rulebook: `CLAUDE.md`, `docs/INVARIANTS.md` (T1 to T63), `docs/TECH-DESIGN.md`, `docs/MILESTONES.md`, `docs/GITHUB.md` and `docs/DESIGN-HANDOFF.md`;
- design handoff 0's brief (`docs/design/handoff-0/brief.md`): the component sheet and 23 key screens with the renders' known differences corrected;
- the logs: `docs/DECISIONS.md` (ADR-001 to ADR-026), `docs/QUESTIONS.md` (FQ1 to FQ26), `docs/LIMITATIONS.md`, `docs/PROGRESS.md`, `docs/GATES.md` and this journal;
- `design/reference/INVENTORY.md` (generated from the UI/UX spec's index of 72 families) and the READMEs, `README.md`, `.github/pull_request_template.md`, `.gitignore`, `.claude/settings.json` and `.yamllint.yaml`;
- the journal tools from Yuvli's adaptation of Tadayo's (ADR-018): `tools/ci/journal_check.py` now knows the lanes `api`, `app` and `web` and keys audit rows by T, A, P, F, UX, "spec §" and "ux §", and its tests use Stage 0's names and three lanes.
**Why:** To start Stage 0 with the specs, the rulebook and the founder's decisions in one place, so that the first session can work from the repository alone.
**Verified:**
- `python3 tools/ci/journal_check_test.py`: 30 tests, OK. `python3 tools/ci/journal_hook_test.py`: 6 tests, OK. Both ran in a scratch git repository holding the pack.
- `python3 tools/ci/journal_check.py --all`: exit 0.
- `(cd docs/reference/v1-handoff && sha256sum -c --ignore-missing ../MANIFEST-v1-handoff.sha256)`: every file OK; only the two left-out `.docx` files are absent. The bundle's zip had SHA-256 `ee5a846e…794ac`.
- This bundle against the Allo Bro one of 3 December, as that one was against the Faso Bro one of 2 December: the three PDFs' words match once the name is mapped back, apart from the edition date; the text files differ only in the name; and the only pictures that changed are the wordmarks, the share cards and the renders of S10 and W01, where the wordmark or the name appears (`docs/reference/README.md`).
- The build spec's Markdown edition matches its PDF's sections 01 to 41 word for word, apart from line-break hyphens and section labels. The UI/UX spec's edition matches its PDF word for word, apart from the pictures' alt texts, line-break hyphens and two link targets (`docs/reference/README.md`).
- The UI/UX spec's 32 pictures are its Word file's own, byte for byte: 31 in `design/reference/ux-v1/`, and the wordmark, which is `design/reference/brand/logos/Mon_Bro_Wordmark_Forest.png`. Every file in `design/reference/brand/` but its README is byte-identical to the bundle's.
- A cross-reference script, run over the pack (not shipped): every T, FQ, ADR, A, P, F, UX, KD and SP number and every screen id the rulebook and the logs cite exists, as do 201 citations of spec sections, 167 of ux sections, 43 quoted and 40 numbered section names, and 47 Markdown links. The backticked paths that don't exist yet are the ones Stage 0 creates, and Tadayo's own files, named as Tadayo's.
- `design/reference/INVENTORY.md`: 283 states in 72 families, no slug or title twice; each of the 28 screen renders maps to exactly one state.
- Contrast of the brand's pairs, computed from `design/reference/brand/tokens/mon_bro.json`: the brand guide's figures hold (white on forest 9.00:1, ink on cream 13.75:1); coral #E05C48 stays under 4.5:1 against white and every other colour in the tokens (at most 4.03:1, on ink).
**Not verified:** Nothing ran against GitHub, Expo, Apple, Supabase or Fly: no account, environment or repository content existed when the pack was written. Still to confirm in Stage 0: the network list, the hook in a Mon Bro session, the pinned Expo SDK against the stores' Expo Go, and each of Tadayo's and Yuvli's rows in `docs/LIMITATIONS.md`.
**Decisions and questions:** ADR-001 to ADR-026 decided. FQ1 to FQ5 answered by the founder on 2 December 2026, FQ6 by his standing rule; FQ7 to FQ26 open, with defaults. FQ26 records his report that uploaded builds never reach TestFlight. Section 0.8 lists where the build departs from the sources, and `design/reference/INVENTORY.md` the renders' known differences (KD1 to KD14).
**Next:** Unpack the pack on `api/st0-unpack`, as section 1.1's "Next, in order" says in step 1. Done when PR #1 says it's ready for the founder.

### 3.2 api lane

#### 2026-12-07 12:45 UTC · api · api/st0-format · PR none
**Did:** The French formatter the web lane asked for (`docs/plans/stage-0-format.md`):
- `packages/domain/src/format/amount.ts`: `formatAmount` ("15 000 F CFA"), `formatAmountShort` ("13 500 F") and `spokenAmount` ("13500 francs CFA"). Whole, non-negative, safe francs only (T38).
- `packages/domain/src/format/date.ts`: `formatDateTime`, `formatConfirmedAt` and `formatFullDateTime` in branch time, Africa/Ouagadougou. No `Intl`, and no clock read: today comes in as `now` (T1).
- `index.ts`, exported as `@monbro/domain/format` in `packages/domain/package.json`.
- Also: FQ29, the plan, the audit rows for T1, T4 and T48, and sections 1.1 and 1.2. Section 1.1 now records PR #6's merge, the web thread's start and handoff 0's check.
**Why:** The web lane needs it, through the coordinator: Studio uses a local helper until it lands. Slice 5 waits on Supabase `monbro-dev`.
**Verified:**
- `pnpm -r run test`: domain 212 (16 new), contracts 416, design-tokens 14, all pass.
- `pnpm lint`, `typecheck`, `format:check` and `lint:copy`: clean.
- Mutations: dropping "1er", always printing the year, a one-hour offset, rounding the seconds, and plain spaces in amounts each fail the tests.
- Node 26's time-zone data gives Africa/Ouagadougou UTC+0 from 1970 to 2027.
**Not verified:** `ci` on this commit: quoted in the PR. Hermes on a phone: the code uses no `Intl`, so nothing differs there.
**Decisions and questions:** FQ29 (the time of day in dates), default "18 h" on the hour and "08:40" otherwise. No ADR.
**Next:** Push `api/st0-format`; when `ci` is green, open the PR and run the fresh-subagent review.

#### 2026-12-07 12:57 UTC · api · api/st0-format · PR #7
**Did:** Fixed or answered every finding of PR #7's review by a fresh subagent (1 must-fix, 5 should-fix, 4 nits; each with its answer in the PR):
- Must-fix: `formatConfirmedAt` inside a sentence now says "le 1er décembre à 09:05" for another day ("Confirmé le 1er décembre…").
- Should-fix: instants parsed with `Date.UTC` from the regex's parts, never `Date.parse` (V8 turns 2026-02-30 into 2 March), refusing 24:00, minute 60 and second 60; a `Date` from another realm accepted; an independent check against Node's `Intl` from 1990 to 2040 plus literal assertions; FQ29 now names the leading zero, midnight's "0 h", the year rule and the dropped seconds; this entry corrects the 12:45 entry's Hermes claim.
- Nits: the plan's zone wording; the short form's citations (spec §22, §10.3, ux B16); `now` is the server's current time, not a cached answer's `server_time` (T52); stale lines in sections 1.1 (FQ28, section 1.4) and 1.3 (handoff 0's delivery and handoff 1), and the T50 row.
**Why:** The review, before the founder sees the PR (`docs/GITHUB.md`).
**Verified:** `pnpm -r run test` (domain 214 with the formatter's 18, contracts 416, design-tokens 14), `pnpm lint`, `typecheck`, `format:check`, `lint:copy`: all pass. Removing the minute or second check fails the 18:60 and 18:00:60 refusals. `ci`'s run on this commit is linked in the PR.
**Not verified:** Hermes. The 12:45 entry said nothing could differ there: that was too strong. The code avoids `Intl` and, since this commit, `Date.parse`, but nothing has run on Hermes yet; the app's tests and snapshots from slice 9 will. TalkBack and VoiceOver reading "13500 francs CFA", "08:40" and "18 h": on the founder's phone once screens exist.
**Decisions and questions:** FQ29's default unchanged, its consequences listed. No ADR.
**Next:** Tell the founder PR #7 is ready, naming the head; merge it once he approves it there; then tell the coordinator.

#### 2026-12-07 13:39 UTC · api · api/st0-signin-contract · PR none
**Did:** Studio's sign-in in the contract, from the web lane's slice 9 reviews relayed by the coordinator (`docs/plans/stage-0-signin-contract.md`):
- `verifySignInCode`: with `client: studio`, a right code for a number that isn't Studio staff spends the code, creates no account and no session, and answers FORBIDDEN, the same whether or not the number has a marketplace account. FORBIDDEN joins its errors and its description in `errors.ts`.
- `CodeRequest` requires `installation_id`, so code requests can be limited per installation as `requestSignInCode` promised; Studio sends a per-browser id.
- The fixture `second_factor_enrollment` (`enrollment_required: true`).
- `openapi.json` rewritten. Also sections 1.1 to 1.3 (brought to the state on `api/st0-format`, then this branch), the T21 and T50 rows, and the spec §28 row.
**Why:** The contract made a marketplace account and a session for anyone signing in to Studio, which Studio had to sign out, and a failed sign-out left the session live. Least privilege (spec §32). The installation id was promised but missing.
**Verified:** `pnpm -r run test` (contracts 421: contract 387 and Prism mock 34; domain 196; design-tokens 14), `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `pnpm -r run openapi:check`: all pass.
**Not verified:** The API's enforcement: slice 6. `ci` on this commit: quoted in the PR.
**Decisions and questions:** The Studio rule is access control within spec §32, decided here and flagged in the PR, not a product question. A per-address limit: slice 6 decides. S01's localities by name: Stage 1. No ADR, no FQ.
**Next:** Push; when `ci` is green, open the PR and have it reviewed for privacy and security.

#### 2026-12-07 13:50 UTC · api · api/st0-signin-contract · PR #9
**Did:** Fixed or answered PR #9's two reviews (`docs/plans/stage-0-signin-contract.md` has the result):
- Privacy and security (no must-fix; 4 should-fix, 2 nits). Fixed: the code is checked first, before the number is looked up, with the same wrong, expired and rate-limited answers for every number; a `studio` code goes only to Studio staff (`CodeRequest` gains `client`), so Studio's page can't text anyone and needs no address limit; the installation is a hint, with an overall hourly cap on the app's codes; codes bound to their installation and client, and second-factor tokens to their installation (`SecondFactorEnrollmentRequest` gains `installation_id`); a repeated enrolment voids the unverified secret; the installation id kept out of logs beside a phone (T13). Answered: the enrolment window's length goes to slice 6.
- General (no must-fix; 5 should-fix, 6 nits). Fixed: a `studio` sign-in never answers a session, and the plan tells Studio to treat `signed_in` as a failure; the staff-grant script must grant by phone and create the account (slice 6's notes); `docs/PROGRESS.md` updated; FQ29 cited only as arriving with PR #7; CODE_EXPIRED names a used code; per-use installation descriptions; the header comment; the test's name; `Client`'s description. Answered: section 1.3's design line (the api lane holds it until the app thread starts, as on `api/st0-format`); FORBIDDEN's shared French message (Studio uses its own copy).
**Why:** The reviews, before the founder sees the PR (`docs/GITHUB.md`).
**Verified:** `pnpm -r run test` (contracts 423: contract 388 and Prism mock 35; domain 196; design-tokens 14), `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `pnpm -r run openapi:check`: all pass.
**Not verified:** The API's behaviour: slice 6. `ci` on this commit: in the PR.
**Decisions and questions:** Staff-only Studio codes and the binding are access control within spec §32 and T21, flagged in the PR. No ADR, no FQ.
**Next:** When `ci` is green, fill the PR's Review section and tell the founder it's ready, naming the head.

#### 2026-12-07 13:59 UTC · api · api/st0-signin-contract · PR #9
**Did:** Answered PR #9's third review, of the fixes in `5e114cf` (1 must-fix, 4 should-fix, 5 nits), by simplifying:
- Dropped staff-only `studio` codes and `client` on `CodeRequest`. Findings 1, 2 and 7 showed `client` is self-declared, so it needed decoy challenges, equal timing through an outbox that can't hold a hashed code, and its own limits, or it locked numbers out. Every number gets its code again, with the same answer; Studio adds no SMS route, as `POST /v1/auth/code` is public.
- Dropped the overall hourly cap and the address sentence from the contract (finding 3): slice 6 weighs a guard on SMS costs that can't stop every sign-in, and keeps Studio's server out of any address limit.
- Kept: the code checked first, against its installation, with the same answers for every number; FORBIDDEN with no account and no session; second-factor tokens bound to their installation; the enrolment fixture.
- Added: the Studio role checked again at both second-factor steps, FORBIDDEN (finding 8); the `ops` staff-grant script opens enrolment, resets and unlocks (finding 5); FORBIDDEN's description says "after a right code" (finding 4); `CodeChallenge` says "or is Studio staff"; the plan no longer claims binding stops cookie theft (finding 9).
- Sections 1.3 and the T50 row back to `main`'s (finding 10, and the general review's): PR #7 carries those lines.
**Why:** The reviews, before the founder sees the PR (`docs/GITHUB.md`).
**Verified:** `pnpm -r run test` (contracts 423: contract 388 and Prism mock 35; domain 196; design-tokens 14), `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `openapi:check`: all pass.
**Not verified:** The API's behaviour: slice 6. `ci` on this commit and the last review: in the PR. The PR's description (finding 6) is rewritten after this push.
**Decisions and questions:** As in the 13:50 entry. No ADR, no FQ.
**Next:** One last fresh review of this commit; then the PR's description, and the founder.

#### 2026-12-07 14:07 UTC · api · api/st0-signin-contract · PR #9
**Did:** Fixed PR #9's fourth review, of `d9bd094` (no must-fix; 3 should-fix, 3 nits):
- The plan says Studio must limit its sign-in calls per address and per number if slice 6 leaves its server out of an address limit, or else pass the caller's address on with a credential (finding 1).
- `second_factor_token` is a secret, never logged, kept by Studio in an HttpOnly cookie; the installation id is never logged beside a token (finding 2).
- Slice 6's notes ask how the per-number limits recover and how staff still sign in while someone spends their number's tries, with a test (finding 3; older than this PR).
- "A right code verified with `client: studio`" (finding 4); "before the number's account or Studio role is looked up", RATE_LIMITED among the same answers, and what happens when the number's tries run out (finding 5); the enrolment's secret never outlasts the token, the fixture aligned at 08:45, and the token checked before the role at both second-factor steps (finding 6).
**Why:** The last review, before the founder sees the PR (`docs/GITHUB.md`). Small wording fixes: no further review.
**Verified:** contracts 423 tests (contract 388, Prism mock 35), `openapi:check`, `pnpm lint`, `typecheck`, `format:check`, `lint:copy`: all pass.
**Not verified:** The API's behaviour: slice 6. `ci` on this commit: in the PR.
**Decisions and questions:** None new.
**Next:** When `ci` is green, rewrite the PR's description and tell the founder it's ready, naming the head.

#### 2026-12-07 15:08 UTC · api · api/st0-signin-contract · PR #9
**Did:** Kept `main` green after the web lane's PR #8. With `main` merged in, Studio's smoke tests (`apps/studio/e2e/signin.spec.ts`, `ci`'s `web-smoke` step, against this mock) failed 13 of 35: Studio sends no `installation_id` on the code request or the enrolment, and can't before the contract has it, since the mock refuses unknown fields. So `installation_id` is optional in `CodeRequest` and `SecondFactorEnrollmentRequest` until the web lane's next PR sends it, each saying so; the tests check a malformed id is still refused. One more failure: Studio's test reads the enrolment's secret at 08:50, so the second factor's token fixtures move to 08:50 and the secret back to 08:50, and it still never outlasts its token. The plan's "Landing beside Studio's shell" says why.
**Why:** No PR merges with `ci` red, and a lane mustn't edit another's files (`docs/MILESTONES.md`, "Lanes").
**Verified:** Studio's smoke tests, 35 of 35, against this contract (`pnpm --filter @monbro/studio test:smoke`, after a fresh build); 13 failed before this commit. Contracts 423 tests, `openapi:check`, `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `pnpm -r run test` (Studio 25, site 26, domain 214, design-tokens 14).
**Not verified:** `ci` on this commit: in the PR.
**Decisions and questions:** Optional until Studio sends it, then required: section 1.2, step 2. The founder approved `aab23fe`; this head needs his approval again.
**Next:** `ci` green, then ask the founder to approve the new head.

#### 2026-12-07 15:22 UTC · api · api/st0-signin-contract · PR #9
**Did:** Fixed a fifth review by a fresh subagent, of `8ef7d3b`'s transitional fields (3 should-fix, 4 nits):
- Should-fix, fixed: "the API requires it from slice 6, and the api lane then makes it required here" was in an impossible order, since slice 6's routes register these schemas (ADR-031). Both descriptions, the plan, step 2 of section 1.2 and `docs/PROGRESS.md` now say: required in the contract no later than slice 6's routes.
- Should-fix, fixed: a missing installation must never match. The descriptions say a code asked for without it never verifies and a token sent without it never works (`requestSignInCode`, `enrollSecondFactor`), and the plan's "For slice 6" adds the tests (422 without the field; a code or token bound to no installation never verifies).
- Should-fix, fixed: the plan's "Tests first" named the old tests and a 422 the mock no longer gives.
- Nits: the enrolment test now checks its field's description too; a new test, "show an enrolment secret that never outlasts the second factor's token", guards the fixtures. Answered: the code-request test's `client: "studio"` check stays, since a code request takes no `client`. For the web lane, through the coordinator: Studio's smoke test plants a token expiring at 08:45 beside a secret at 08:50, and its comment that the mock has no enrolment fixture is out of date.

Also recorded handoff 1's export and its check (section 1.2, step 4; section 1.3's design line; T50's row; `docs/PROGRESS.md`).
**Why:** Every finding fixed or answered before the founder approves (`docs/GITHUB.md`).
**Verified:** Contracts 424 tests (contract 389, mock 35), `openapi:check`, `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `journal_check.py --branch` and `--all`. Handoff 1: `/mnt/project-files/design/handoff-1/check-draft.md` (SHA-256 of the export, 61 of 61 frames, tokens, fonts, copy, the two questions).
**Not verified:** `ci` on this commit: in the PR. Studio's smoke tests run there; only descriptions and a test changed.
**Decisions and questions:** None new.
**Next:** `ci` green, then ask the founder to approve the new head; tell the coordinator about handoff 1.

#### 2026-12-07 16:18 UTC · api · api/st0-schema · PR none
**Did:** Stage 0 slice 5 (`docs/plans/stage-0-schema.md`), section 1.2 lists it in full:
- `db/bootstrap.sql`, the migration runner (`services/api/src/db/migrate.ts`, from Tadayo's) and migrations 0001 to 0003: the schema `app` closed to Supabase's roles (T15), shared types, and geography and identity with the number apart from the profile (T13, T17);
- `db/dev/dev_clock.sql` and the time module (`services/api/src/time/`; T1, T5);
- the authorization module and the projections (`services/api/src/authz/`; T6, T7, T9, T20);
- the API (`services/api/src/app.ts`): the contract's operations registered from their declarations, the health check built, the rest listed with their slice;
- the privacy matrix, its harness and the leak scanner (`tests/src/privacy/`), with planted faults proving each check;
- `services/api` and `tests` added to `pnpm-workspace.yaml`.
**Why:** Stage 0's slice 5 (`docs/plans/stage-0.md`). The founder made Supabase `monbro-dev` (Paris, data API off, PostgreSQL 17.12, `dev` limited to `main`) at 15:44 UTC.
**Verified:** Against Docker's `postgres:17.11` made as `ci` makes it: `ci_steps.py db-check`, `db-bootstrap`, `db-tests` (33 tests) and `privacy` (19). A mutation check: widening the API's whitelist with a new field, and logging a number, failed the matrix with shape, whitelist and log findings. `services/api` 30 tests; `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `pnpm -r run test`, `openapi:check`, `audit`, `install --frozen-lockfile`, `journal_check.py --branch` and `--all`.
**Not verified:** `ci` on this commit: in the PR. Nothing ran on `monbro-dev` (slice 8b's `ops`); the API's container and Fly from slice 8a and 8b.
**Decisions and questions:** No FQ. The matrix's signed-in roles send made-up tokens until slice 6 builds sessions; the connection refuses a database that isn't on the loopback until slice 8b pins TLS (`db/connection.ts` `requireLoopback`); the 15 roles the schema can't make yet are listed with their slices (`tests/src/privacy/matrix.ts` `PENDING`).
**Next:** Open the PR; `ci` green; the reviews; the founder's approval (section 1.2).

#### 2026-12-07 16:53 UTC · api · api/st0-schema · PR #10
**Did:** Fixed or answered PR #10's two reviews (general; privacy and security), each change in the plan's "Changed after the reviews" (`docs/plans/stage-0-schema.md`):
- the connection takes only a loopback URL with no query string, and pins its host, TLS, debug and SCRAM (`services/api/src/db/connection.ts`);
- an unreadable path answers the neutral 404 with its headers and log line; no HEAD; `INVALID_REQUEST` names only a declared field (`services/api/src/app.ts`);
- `decide` takes `ServerNow`; staff management as the contract says; projections refuse nested objects (`authz/`);
- more closure checks, among them an API role made a member of `monbro_app` (`migrate.ts` `closedProblems`, `db/bootstrap.sql`); migration errors without driver messages (`describe`);
- display names refuse controls, bidi and edge spaces, the same in the contract and the database; the dev clock's one row;
- the scanner: request sentinels, any spacing or encoding, a log allowlist, ids kept out of logs; the harness's T7 rule for answers decided before any lookup; synthetic `+226 00` test numbers (T60).
**Why:** CLAUDE.md's loop: every finding fixed or answered before the founder is asked.
**Verified:** Against a fresh Docker `postgres:17.11`: `ci_steps.py db-check`, `db-bootstrap`, `db-tests` (38) and `privacy` (25). `services/api` 40 tests; `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `pnpm -r run test`, `openapi:check`; no invisible characters in the changed files; `journal_check.py --branch` and `--all`.
**Not verified:** `ci` on this commit: in the PR. Nothing on `monbro-dev` yet (slice 8b).
**Decisions and questions:** Answered in the PR, not changed: unknown query keys stay ignored (OpenAPI declares parameters one by one: a contract decision); prod's own marker waits for slice 8b, whose `ops` dev-clock script refuses any target but `dev`; ownership, objects outside `app` and memberships can't be planted as `monbro_app` (proved through the admin where possible); publications need CREATE on the database, which `monbro_app` lacks; body sentinels and codes in logs from slice 6. No FQ, no ADR.
**Next:** `ci` green; a fresh check of the fixes; the founder's approval (section 1.2).

#### 2026-12-07 16:57 UTC · api · api/st0-schema · PR #10
**Did:** Merged `main` at `d4858d3` (the web lane's PR #11) into the branch as `b6801b7`: the journal's T20 row kept from this branch and T21 from `main`, and both sides' `docs/LIMITATIONS.md` rows kept. Then, in this commit: section 1.1's stage, PR, `main` and `ci` lines name PR #11; section 1.3's design line takes `design/reference/INVENTORY.md`'s counts after PR #11 (287 states, 52 web; 2 built, 4 built from components) and points to the next handoff's list; section 1.2 records the freeze for the web lane's slice 10 and that Studio now sends `installation_id`.
**Why:** `main` moved (CLAUDE.md, "Git"); the api lane keeps the shared block and, until the app thread starts, the design line. The coordinator relayed the freeze and the web lane's counts at 16:54 UTC.
**Verified:** The counts against `INVENTORY.md`'s line 5 on `main` (they sum to 287); `ci` green on `main` at `d4858d3` (run 47872088492); `journal_check.py --branch` and `--all`.
**Not verified:** `ci` on this commit: in the PR.
**Decisions and questions:** `installation_id` becomes required in slice 6, as planned, not in this PR, which the reviews covered without it. No FQ, no ADR.
**Next:** `ci` green; a fresh check of the review fixes; the founder's approval (section 1.2).

#### 2026-12-07 17:14 UTC · api · api/st0-schema · PR #10
**Did:** Fixed what a fresh subagent's check of the review fixes (`f8a363e`) found, 2 should-fix and 6 nits (the plan's "A fresh check of those fixes"):
- the leak scanner pins pino's `level`, `time`, `pid` and `hostname` to the process's own values and fails a line with a repeated key (`tests/src/privacy/scanner.ts` `LOG_FIELDS`, `topLevelKeys`);
- names refuse U+061C, U+200E and U+200F anywhere, and invisible characters at either end, in the contract and migration 0003 alike (`openapi.json` rewritten);
- a failure at a migration's commit or at the ledger names the database's error code only (`migrate.ts` `withoutDetails`);
- `localhost` connects to 127.0.0.1 without a lookup; port 0 refused (`db/connection.ts`);
- the over-long-id test on a route with an id; a matrix row with ids and no answering state is a finding; a doc comment moved; the last real-range test numbers moved to `00`.
**Why:** CLAUDE.md's loop: the fixes were checked by a fresh reviewer before the founder is asked.
**Verified:** Against a fresh Docker `postgres:17.11`: `db-check`, `db-bootstrap`, `db-tests` (38), `privacy` (27). `services/api` 40; `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `pnpm -r run test`, `openapi:check`; no invisible characters in the changed files; `journal_check.py --branch` and `--all`.
**Not verified:** `ci` on this commit: in the PR. The membership check on `monbro-dev`'s roles: slice 8b, before its first migration (plan, "For slice 8b").
**Decisions and questions:** U+FE0F stays allowed at a name's end, since it ends an emoji. No FQ, no ADR.
**Next:** `ci` green; the founder's approval (section 1.2).

#### 2026-12-07 18:35 UTC · api · api/st0-identity · PR none
**Did:** Stage 0 slice 6, the phone sign-in (`docs/plans/stage-0-identity.md`; spec §2, §19, §32; ADR-008; T1, T6, T7, T9, T13, T15, T21, T54, T57):
- the contract requires `installation_id` on the code request and the enrolment (`packages/contracts/src/schemas/identity.ts`, `openapi.json`);
- `db/migrations/0004_sign_in.sql`; `services/api/src/auth/` (tokens, TOTP, sealed secrets, configuration, `dev`'s SMS adapter, limits, the sign-in, session and second-factor commands, their routes); the session check in `app.ts`; `me.ts`, `studio.ts`; the staff-grant script `ops/staff.ts` (`ops:staff`);
- `tests/src/identity/` (sign-in, Studio with PR #9's list, sessions, `/v1/me`, the staff script, recovery); the privacy matrix with real sessions, the three Studio roles live and the nine new rows, the harness's bodies, `If-Match` and planted values, the scanner's `self` and `studio` lists;
- `services/api/src/app.test.ts`: the flaky `%zz` check now reads the answer without its random `request_id` (the coordinator's 18:07 note), and its paths and bodies follow the new routes and fields; `tests/src/db/migrations.test.ts` counts the migrations instead of naming 0004;
- sections 1.1 and 1.2, the audit rows T1, T6, T7, T9, T13, T15, T21, T54, T57 and T60, the spec §26, §28 and §32 rows; `docs/PROGRESS.md`.
**Why:** Slice 6 of `docs/plans/stage-0.md`, after the freeze ended at 17:55 UTC.
**Verified:** against Docker's Postgres 17.11: `test:db` 92 pass (54 new), `test:privacy` 28 (no findings across every cell); `pnpm -r run test` (contracts 424, domain 214, design-tokens 14, api 57, studio 34, site 26); `pnpm lint`, `typecheck`, `format:check`, `lint:copy`, `openapi:check`: clean. The test database holds no row afterwards.
**Not verified:** `ci` on this commit (next push); Studio's smoke tests against the contract's required `installation_id` run in `ci`'s `web-smoke`. `dev`: no SMS goes anywhere until FQ11; slice 8b sets the keys.
**Decisions and questions:** The plan's limits and lifetimes, opaque tokens kept as keyed hashes, no per-address limit until FQ11's provider, interests NOT_FOUND until Stage 1: security parameters within ADR-008, recorded in the plan, no ADR. None in QUESTIONS or LIMITATIONS.
**Next:** Push `api/st0-identity`; when `ci` is green, open the PR and run the two fresh reviews (section 1.2).

#### 2026-12-07 19:12 UTC · api · api/st0-identity · PR none
**Did:** Fixed or answered two fresh reviews of `e8d8eba` (general; privacy and security). Must-fix:
- a wrong code after a number's window rolled over answered 500 (a CHECK in `db/migrations/0004_sign_in.sql`): dropped; regression in `sign-in.test.ts`;
- an installation id in capitals broke the limits' key (500), the code, the refresh (revoking the session) and the second factor: lower-cased once at each handler (`auth/handlers.ts` `installationOf`), tested at each;
- a code in the code request's own answer went unscanned: each sign-in number's code is now fixed before it's asked for and planted (`tests/src/privacy/world.ts`), the scanner allows only the API's answer headers (`scanner.ts`), and handed-out tokens, challenges and secrets stay out of the logs (`harness.ts` `handedOut`); a planted `x-trace` header with the code was caught in the real matrix.
Should-fix: a new code deletes the number's earlier ones, an ended one forgets its installation, installation rows keep no resend time (CHECKs); revoke ends the account's Studio sessions (`studio_role_revoked`) and an earlier second factor's token counts only roles it was issued under; the session check runs `onRequest`, before the body, and asks `decide` for the session's kind (`app.call`, `session.own`); the lock's RATE_LIMITED says 86 400 seconds, as the contract requires a `Retry-After`; `resend_available_at` includes a filled window's end; tests for the 30-day renewal, `unlock` clearing wrong tries, a refused Studio code being spent; the T21 and T54 rows. Nits: `second_factor_at`, `activeStudioRoles`, refresh successors from a stored random seed, placeholder keys refused, live-session counts and wording in the script, its errors by kind only, no clock moved backwards in tests, the log test on its own kit, comments, dead code.
Also: the `dev` environment's record corrected (it didn't exist at 15:48; made at 19:09 UTC), and Expo's and Apple's setup recorded (section 1.1; `docs/LIMITATIONS.md`, `docs/PROGRESS.md`).
**Why:** CLAUDE.md's loop: every finding fixed or answered before the PR is reported ready.
**Verified:** against a fresh Docker `postgres:17.11`: `test:db` 103, `test:privacy` 31, no findings; `services/api` 59; `pnpm lint`, `typecheck`, `format:check`: clean.
**Not verified:** `ci` on this commit (next push). The per-address limit and SMS-cost guard: with FQ11's provider.
**Decisions and questions:** Answered, not changed: an enrolment started in its window can finish up to 10 minutes after; fixed windows allow a burst at their edge; `sign_in_code.installation_id` stays nullable, for ended codes. Lockouts by anyone who knows a number, and caller-chosen installation ids, are known limits until FQ11's slice (plan; FQ11 note). The worker's first job sweeps dead codes. No ADR.
**Next:** Push, open the PR when `ci` is green, have the fixes checked (section 1.2).

#### 2026-12-07 19:38 UTC · api · api/st0-identity · PR none
**Did:** Merged `main` (PR #14, Studio's sealed cookies) in at `e35d98f`, then fixed or answered a fresh check of `b8d6484`'s fixes. Must-fix: `sessions.test.ts` "keeps a random seed on a spent refresh token …" could flake, its two tokens sharing an instant on the fake clock: the clock moves a minute, and the rows sort spent first. Should-fix:
- the steps a cell takes before its request went unscanned: they go through the harness's `inject` (`tests/src/privacy/harness.ts`, `matrix.ts` `CellContext`), scanned once the cell's own values are planted, a value a step's own answer handed out excepted; a step outside the contract is a coverage finding;
- a 429 without `Retry-After`, or with one that isn't the body's wait, is a shape finding (`scanner.ts`);
- a right `studio` code and a second factor's token asked their role check outside the authorization module: now `decide`'s `studio.sign_in` (T6);
- the session kind keyed on a path prefix: signing out is named by its operation (`app.ts` `ANY_SESSION`);
- teeth for a value the world plants during a request (`harness.test.ts`), and the installation's tenth code's `resend_available_at` (`sign-in.test.ts`).
Nits: a comment on expired codes (`sign-in.ts`), the plan's reset line, the script's failure message (`ops/staff-main.ts`), and a known limit in section 1.1: the CHECKs assume the database clock never steps back.
**Why:** CLAUDE.md's loop: every finding fixed or answered before the PR is reported ready.
**Verified:** against a fresh Docker `postgres:17.11`: `test:db` 103, `test:privacy` 33, no findings; the flaky test five runs in a row; `services/api` 60; `pnpm lint`, `typecheck`, `format:check`, `lint:copy`: clean.
**Not verified:** `ci` on this commit (next push); `b8d6484` and `e35d98f` got no `ci` run on GitHub, which this push should show.
**Decisions and questions:** Answered, not changed: a reset can't race a verify for the same number, as both lock its limit row first (`ops/staff.ts` header). No ADR.
**Next:** Push, open the PR when `ci` is green (section 1.2).

#### 2026-12-07 20:26 UTC · api · api/st0-app-ci · PR none
**Did:** Slice 7's first commit, from `main` at `46f10a2` (PR #15), under the coordinator's freeze (20:04 UTC; the web and setup threads have no branch to merge). `.github/workflows/app.yml`: a gate (skips while neither the branch nor `main` has `apps/mobile`, fails once `main` has it and the branch doesn't, T58); a read-only job that builds a standalone APK (`expo prebuild`, Gradle release for x86_64), boots Android's emulator (`reactivecircus/android-emulator-runner` v2.38.0, API 35, KVM checked) and has Maestro 2.13.0 (SHA-256 checked) open each Lab state the app's `lab:states` script lists at `<scheme>://lab/<id>`, wait for `lab-ready-<id>`, and screenshot it at 390 and 320 points and 390 with 200 % text; contact sheets and side-by-sides with references; a `publish` job, the only writer, to `<branch>/<short-sha>/app/` on `evidence`. `.github/workflows/app-preview.yml`, by hand, in the environment `preview`: EAS CLI 28.2.0 installed before the token is in reach; then the runtime checked against Expo Go's (`exposdk:<sdk>`), `eas init` (which makes the EAS project under the token's account the first time), `eas update` for Android and iOS, and the link `exp://u.expo.dev/<project>/group/<group>` in the summary and in `expo-go.md`. `tools/ci/web_evidence.py`: `push` and a `kind` for `evidence_path`, shared.
**Why:** `docs/plans/stage-0.md` slice 7; `docs/TECH-DESIGN.md` sections 2 and 10. The app thread starts once `app` has run green.
**Verified:** in the session: `tools/ci/app_steps_test.py` 42 tests (seven planted mutations each caught), `web_evidence_test.py` 40, every `tools/ci/*_test.py`; `actionlint`, `yamllint -c .yamllint.yaml`, `zizmor --offline --persona pedantic`: no findings. Expo Go's link form read from `qr.expo.dev`; the `sdkVersion` runtime policy read in `@expo/config-plugins` 58.0.14 and EAS CLI 28.2.0's source.
**Not verified:** anything on GitHub yet: the next pushes.
**Decisions and questions:** The EAS project is made by the workflow's `eas init` under the founder's account, as plan risk R4 says; the project's owner isn't written in the repository or on `evidence`. `app-preview` can be dispatched only once it's on `main` or has run once, so the check branch alone adds a push trigger to prove it. No ADR: the workflows follow `docs/TECH-DESIGN.md`.
**Next:** Push; then the check branch (section 1.2).

#### 2026-12-07 20:34 UTC · api · api/st0-app-ci · PR none
**Did:** `tools/ci/app_steps.py` `kvm`: after `udevadm trigger`, `udevadm settle --timeout=30`, then up to 10 looks a second apart before it fails; two tests for the wait and the give-up.
**Why:** on `api/st0-app-check` at `0486cc7`, `app`'s `shots` job (run 47912003150) stopped at "hardware acceleration for the emulator": `/dev/kvm` was there but not yet open to the runner's user. `trigger` returns before udev applies the rule.
**Verified:** in the session: `tools/ci/app_steps_test.py` 44 tests, `web_evidence_test.py` 40, every `tools/ci/*_test.py`; the linters on both workflows (unchanged). On GitHub at `0486cc7`: `app-preview` green in both jobs (run 47912003189).
**Not verified:** `kvm` on a runner, the build, the emulator and Maestro: the next push of the check branch.
**Decisions and questions:** None.
**Next:** Merge this branch into `api/st0-app-check`, push both and read `app`'s run (section 1.2).

#### 2026-12-07 21:06 UTC · api · api/st0-app-ci · PR none
**Did:** `tools/ci/app_steps.py`: when a display's flow fails, `diagnose` writes the activity on top, the screen's elements (`uiautomator dump`, through `screen_text`) and the last 150 lines of the log's errors and JavaScript lines to the job's log and to `diagnosis-<display>.txt` in the failure artifact; it never raises. Three tests. `docs/LIMITATIONS.md`: four rows (`ci` started late or not at all; KVM and udev; a by-hand workflow tried on its own branch; artifacts out of the session's reach) and the workflow-push row brought up to date.
**Why:** at `fcbf418` (run 47913080157) Maestro didn't find `lab-ready-check-home` at 390, 320 or 390 with 200 % text, and its output is only in the `app-failure` artifact, whose storage host the session's proxy refuses.
**Verified:** in the session: `tools/ci/app_steps_test.py` 46 tests, every `tools/ci/*_test.py` through `ci_steps.py tools-tests`. On GitHub at `fcbf418`: `app-preview` green by push and by REST dispatch (204); the founder opened the Expo Go link on their iPhone (20:52 UTC); `app`'s KVM step, Maestro's install and the APK build passed.
**Not verified:** why Maestro didn't find the Lab state: the next run's log says.
**Decisions and questions:** The diagnosis goes in a public log; the emulator holds only the Lab's fixtures. `docs/plans/stage-0.md` section 2's "Starting a workflow through REST" row is answered (it works) in `docs/LIMITATIONS.md`; the plan itself changes in slice 8a, as guard 1 keeps it out of this PR.
**Next:** Merge this branch into `api/st0-app-check`, push both, and read `app`'s log (section 1.2).

#### 2026-12-07 21:29 UTC · api · api/st0-app-ci · PR none
**Did:** `tools/ci/app_steps.py` `gradle`: the release build's output is captured and printed; a build whose output says a download failed (`DOWNLOAD_FAILED`: "could not resolve", "could not GET", a timeout, a reset, a 5xx) is tried once more, and any other failure stops at once. Two tests. A `docs/LIMITATIONS.md` row.
**Why:** at `8f2dc20` (run 47919056266) the build failed in 22 s: Gradle couldn't fetch React Native's `foojay-resolver-convention` plugin from its plugin portal, though the same build had passed at 20:49 UTC (run 47913080157). So Maestro's diagnosis didn't run.
**Verified:** in the session: `tools/ci/app_steps_test.py` 48 tests, every `tools/ci/*_test.py` through `ci_steps.py tools-tests`.
**Not verified:** the retry on a runner, and why Maestro didn't find the Lab state: the next run.
**Decisions and questions:** One more attempt, not more: a real build failure costs at most one extra configuration phase, as Gradle fails a missing artifact early.
**Next:** Merge this branch into `api/st0-app-check`, push both, and read `app`'s log (section 1.2).

#### 2026-12-07 21:54 UTC · api · api/st0-app-ci · PR none
**Did:** `tools/ci/app_steps.py` `sheets`: a contact sheet is as many screenshots wide as there are states, up to six (it was always six, leaving blank columns); a test with real ImageMagick checks the width, another the cap. A `docs/LIMITATIONS.md` row: Android's nonlinear text scaling at 200 %.
**Why:** the first green run's sheets (`evidence:api/st0-app-check/9f84d04/app/`) were four blank columns wide with the check branch's two states.
**Verified:** on GitHub at `9f84d04` (the check branch): `app` green in all three jobs (run 47923416978), `app-preview` green (run 47923416999); `ci` there fails as designed (guard 1, and `test_app_preview_runs_only_by_hand` against the check branch's push trigger). On this branch at `ae52933`: `ci` and `app` green (runs 47923412866, 47923413121). I looked at the sheets and the side-by-side with B04: each state, at each display, text wrapping at 320 and with 200 % text. In the session: `tools/ci/app_steps_test.py` 49 tests, every `tools/ci/*_test.py` through `ci_steps.py tools-tests`.
**Not verified:** why `fcbf418`'s run (47913080157) found no Lab state at any display; no rerun has failed since, and a failure now logs the screen.
**Decisions and questions:** None.
**Next:** Push, merge into the check branch for one more full run, and open slice 7's PR (section 1.2).

#### 2026-12-07 21:56 UTC · api · api/st0-app-ci · PR none
**Did:** `app.yml`'s push paths and `tools/ci/app_steps.py` `TRIGGERS` (which `test_triggers_match_the_workflow` holds equal) add the workspace's root files and lockfile (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.nvmrc`) and the scripts the workflow runs (`tools/ci/ci_steps.py`, `toolchain.py`), as `web.yml` lists its own.
**Why:** a lockfile-only change moves the app's dependencies without touching `apps/mobile/`, and a change to `ci_steps.py`'s install changes how `app` installs; either must run `app`.
**Verified:** in the session: `tools/ci/app_steps_test.py` 49 tests, every `tools/ci/*_test.py` through `ci_steps.py tools-tests`; `actionlint`, `yamllint -c .yamllint.yaml` and `zizmor --offline --persona pedantic` on `app.yml`: no findings.
**Not verified:** the next runs on GitHub.
**Decisions and questions:** None.
**Next:** Push, merge into the check branch for one more full run, and open slice 7's PR (section 1.2).

#### 2026-12-07 22:22 UTC · api · api/st0-app-ci · PR #16
**Did:** PR #16 opened at `4d7ccdc` (`ci` green, run 47928511311); a fresh subagent's review fixed or answered:
- Medium, fixed: EAS CLI installs with `npm ci` from a committed lockfile (`tools/ci/eas-cli/`, 525 packages each pinned by SHA-512 from registry.npmjs.org, checked by a test), its version read back; `preview` refuses an `app.config.*`, so only the static `app.json` is read with the token.
- Medium, fixed: the gate fails closed. No `origin/main` stops it, and it reads path-limited history (trees only, no lazy fetch), so a branch behind a main with the app, a branch that deletes it, and main after such a merge all fail (finding 3 too). Tests use real repositories, one a blobless clone whose origin is gone.
- Low, fixed: Gradle stopped at 40 minutes and Maestro at 11 per display, printing what they had; `eas update`'s progress printed; the update job hands over ids (`preview.json`) and `publish` writes `expo-go.md`; `check` refuses a partial run; ids lose `.` (Maestro reads `id:` as a pattern); at most 400 states; Maestro's and Expo's analytics off; git and file errors end in one line; tests for links, timeouts and a missing screenshot.
- Docs: two `docs/LIMITATIONS.md` rows corrected (`app-preview` ran on the check branch only; `ubuntu-24.04`); the 21:56 entry's `test_triggers_match_the_workflow` is `test_app_runs_on_every_path_the_script_reads_and_by_hand`; section 0.2 holds the app's side of the contract.
- Answered: the token's step still runs the branch's locked code (`expo config`, bundling); only people with write access push or dispatch, and pnpm runs no dependency's build script unless allowed (T58). `preview` reaches any branch's workflow that names it (finding 7): in the PR's risks. TECH-DESIGN section 10 and the plan's REST row change in slice 8a (guard 1).
**Why:** `docs/GITHUB.md`: every finding fixed or answered before the founder's approval.
**Verified:** in the session: `tools/ci/app_steps_test.py` 60 tests (eight more planted mutations caught), every `tools/ci/*_test.py` through `ci_steps.py tools-tests`; `npm ci` from the lockfile installs EAS CLI 28.2.0; the three linters on both workflows: no findings.
**Not verified:** the next runs on GitHub.
**Decisions and questions:** A narrower robot token for `EXPO_TOKEN`, and a required reviewer on `preview`, are the founder's choices (the PR's risks); neither blocks.
**Next:** Push, prove on the check branch, then the founder's approval (section 1.2).

#### 2026-12-07 22:43 UTC · api · api/st0-app-ci · PR #16
**Did:** A fresh subagent checked the 22:22 fixes (`f4cf987`); its points, fixed:
- Medium: `preview` missed names Expo's loader reads (`app.config.mts`, `.cts`, no extension, a folder) and its test looped over the same list. It now refuses any `app.config` entry in `apps/mobile`, tested with a fixed list and a dangling link. The 22:22 entry's "only the static `app.json` is read with the token" claimed too much: config plugins, Metro and Babel still run the branch's code with the token, so the workflow runs only on a branch one trusts (said in `app-preview.yml`, the docstring and the PR's risks).
- Medium: 11 minutes a display fitted about 100 states, not the 400 allowed. A display now gets 60 s and 10 s a state, `MAX_STATES` is 150, every `adb` and tool call has its own limit, and the emulator step's 105 minutes (the job's backstop 180) are checked against the worst case by `test_the_emulator_step_has_time_for_the_largest_lab`. A larger Lab needs the displays split across jobs (`docs/LIMITATIONS.md`).
- Low: EAS CLI reads `DISABLE_EAS_ANALYTICS`, not `EXPO_NO_TELEMETRY` (its `AnalyticsManager.js`); both are set, for `eas` and `expo prebuild` too. The 22:22 entry's "Expo's analytics off" didn't cover EAS CLI.
- Low: Gradle's attempts share one 40-minute deadline, and a retry needs 15 minutes left.
- Tests for the mutations that survived: a branch that had the app main never had, a history git can't read, the preview checked before any push, a runtime that would break the Markdown, a dangling config link. Stale comments and a test id with `.` corrected; a `package.json` that isn't an object and multi-line errors end in one line.
**Why:** `docs/GITHUB.md`: every finding fixed or answered before the founder's approval.
**Verified:** in the session: `tools/ci/app_steps_test.py` 65 tests (the check's five surviving mutations and four more, each now caught), every `tools/ci/*_test.py` through `ci_steps.py tools-tests`; the three linters on both workflows: no findings. On GitHub at `f4cf987`: `ci` and `app` green on this branch; at `9706059` on the check branch, `app` (run 47933369346) and `app-preview` (run 47933369327) green, `expo-go.md` written by `publish` from the ids.
**Not verified:** this commit on GitHub (next push); a real hang on the emulator.
**Decisions and questions:** `MAX_STATES` 150 against the inventory's 235 app states: the app lane splits the displays across jobs when its Lab passes 150 (a CI-configuration PR).
**Next:** Push, prove on the check branch, update PR #16's body, then the founder's approval (section 1.2).

#### 2026-12-07 23:07 UTC · api · api/st0-app-ci · PR #16
**Did:** `tools/ci/app_steps.py`: `shoot` sets `hide_error_dialogs` (`HIDE_ERROR_DIALOGS`) before installing the app, and each display's Maestro flow (`flow`, which now takes the app's name, checked by `app_name`) first closes another app's "isn't responding" dialog if one is up (`OTHERS_NOT_RESPONDING`, tapping `android:id/aerr_close`). One test more, two changed. A `docs/LIMITATIONS.md` row.
**Why:** `app` failed at every display on the check branch at `f4779c7` (run 47937174821), and the diagnosis added at 21:06 showed why: the app's `MainActivity` was resumed under Android's "Pixel Launcher isn't responding" dialog, the only window Maestro could see. That also explains `fcbf418`'s unexplained failure (run 47913080157). Not this PR's code, but `app` must not fail on the emulator's own launcher.
**Verified:** in the session: `tools/ci/app_steps_test.py` 66 tests, every `tools/ci/*_test.py` through `ci_steps.py tools-tests`; the generated flow passes Maestro 2.13.0's `check-syntax` (which catches a misspelt key); the pattern, run through Java 21's regex, matches "Pixel Launcher isn't responding" and "System UI isn't responding" and not "Mon Bro isn't responding". On GitHub at `2c17809`: `ci` and `app` green on this branch (runs 47937169199, 47937169059); `app-preview` green on the check branch (run 47937174748).
**Not verified:** a run with the dialog up and these changes: the next push shows whether the run passes, not whether a dialog appeared.
**Decisions and questions:** The app's own "isn't responding" dialog is left alone, so the app then fails (`hide_error_dialogs` has Android kill it, as with a crash), and the log's diagnosis says why.
**Next:** Push, prove on the check branch, update PR #16's body, then the founder's approval (section 1.2).

#### 2026-12-07 23:38 UTC · api · api/st0-app-ci · PR #16
**Did:** `tools/ci/app_steps.py` `gradle`: a build that failed to download something is tried again after 30 s (`RETRY_WAIT`) with `--init-script tools/ci/gradle-mirror.init.gradle`, a new Gradle init script that points every repository on Maven Central (`repo.maven.apache.org`, `repo1.maven.org`), in settings, plugin management, build scripts and projects of every build, at Google's copy on Cloud Storage. The first attempt still reads Central. Every attempt runs with `--stacktrace`, and `DOWNLOAD_FAILED` also takes a 429. The script is in `TRIGGERS` and `app.yml`'s push paths. Tests: the retry's command and wait, the deadline counting the wait, the script's hosts and containers. `docs/LIMITATIONS.md`'s Gradle row rewritten.
**Why:** `app` failed the build at `88a659e` (run 47941210265) on React Native's `foojay-resolver-convention` plugin "not found", and the retry from 22:22 failed the same way 6 s later. From the session, Maven Central answered 429 ("Your ip has exceeded rate limits") to `curl`, and a small Gradle build failed on it as "Received status code 429": Gradle stops at a 429 rather than trying the next repository, and the block outlasts a quick retry. Central blocks shared addresses, and GitHub's runners share theirs.
**Verified:** in the session: `tools/ci/app_steps_test.py` 67 tests (four planted mutations of the retry, each caught), every `tools/ci/*_test.py` through `ci_steps.py tools-tests`; `actionlint`, `yamllint` and `zizmor` on `app.yml`: no findings. The init script with Gradle 8.14.3 on a composite like React Native's (an included plugin build applying the foojay plugin, a project on Central, a `maven { url }` on `repo1`): resolved, with no request to Central (`--info`); without it, the same build failed on Central's 429.
**Not verified:** the script under Gradle 9.4.1, the version the app builds with (its download host is closed to the session): the next `app` run shows it only if Central refuses its first attempt. The cause of the runners' two failures was not in their logs; Central's 429 is the likely one.
**Decisions and questions:** Google's copy calls itself "not an officially supported Google product", so it serves only the second attempt, for an APK that only the emulator's screenshots use, built in a job with no secret.
**Next:** Push both branches and read the runs, then the founder's approval (section 1.2).

#### 2026-12-08 00:12 UTC · api · api/st0-app-ci · PR #16
**Did:** `tools/ci/gradle-mirror.init.gradle`: Google's copy of Central is added first to every build's plugin repositories (`beforeSettings`), and Gradle's plugin portal is put back after it where the settings named no plugin repository (`settingsEvaluated`). `test_the_mirror_script_points_only_central_at_googles_copy` checks both. `docs/LIMITATIONS.md`'s Gradle row rewritten with what run 47946438185 showed.
**Why:** at `00d4166` (run 47946438185) the first attempt's `--stacktrace` showed Central's 429, and the second attempt, through Google's copy, built React Native's and Expo's plugin builds, then failed on the settings' classpath (`kotlin-stdlib`, `javapoet`, `gson`, `guava`): Expo's `settings.gradle` names no plugin repository, so Gradle used only its plugin portal, which sends what it doesn't host to Central (a 303 to repo.maven.apache.org, seen from the session too) and met the 429 there.
**Verified:** in the session: `tools/ci/app_steps_test.py` 67 tests (removing either new part of the script fails them), every `tools/ci/*_test.py`. With Gradle 8.14.3 and `--info`, on a root settings file with no plugin repository applying a settings plugin from an included build, and on the earlier React-Native-shaped build: both resolved, with no request to Central and the portal asked only for the foojay plugin, where the root's classpath had gone through the portal before; a project plugin only on the portal (`com.github.ben-manes.versions`) resolved, and failed without the portal put back.
**Not verified:** the script under Gradle 9.4.1 (the next `app` run, if Central refuses its first attempt); the app's own projects past settings, which the last run didn't reach on its retry.
**Decisions and questions:** None.
**Next:** Push both branches and read the runs, then the founder's approval (section 1.2).

#### 2026-12-08 01:05 UTC · api · api/st0-image · PR none
**Did:** Slice 8a's first commit (`docs/plans/stage-0-image.md`):
- `infra/api/Dockerfile`, adapted from Tadayo's (ADR-018): one base pinned by digest (`node:26.14.0-trixie-slim`); a `deps` stage that installs pnpm 12.26.0 only from the tarballs `pnpm-lock.yaml` pins, then `pnpm install --frozen-lockfile --prod --filter "@monbro/api..."`; an image of pnpm's tree, `services/api/src`, `packages/contracts/src` and `strings`, owned by root, run as `node` with `node --disable-sigusr1 src/main.ts` on port 8080.
- `infra/api/Dockerfile.dockerignore`: an allowlist of exactly what it copies, without `*.test.ts`, `testing.ts` or `node_modules`.
- `services/api`'s `build` script, `scripts/image.ts`: builds the image, then runs it with no network and checks it (user, Node, modules load, a bare start refuses, no test code or dev tool, nothing writable, no secret setting). `ci`'s `web` step runs every package's `build`, so `ci` builds it from now on.
- `services/api/src/image.test.ts`: 11 tests of the two files against the lockfile, `.nvmrc`, the workspace and the code's imports.
- ADR-034 (proposed): slice 7's departures from `docs/TECH-DESIGN.md` section 10's `app` row, which is rewritten; `docs/plans/stage-0.md` section 2's REST row answered; a `docs/LIMITATIONS.md` row on building in the session; the state for PR #16's merge.
**Why:** `docs/plans/stage-0.md` slice 8a: the image Fly runs from slice 8b on (ADR-024), built in `ci`.
**Verified:** in the session: `services/api` 71 tests (eight planted mutations caught), lint, format, typecheck. The image built from a copy whose `deps` stage trusts the session's proxy; `scripts/image.ts check` passes and each check failed once on a broken image; run against Docker's Postgres 17.11 as `ci` makes it, `/v1/health` answered 200 and `/v1/auth/code` 202, and `docker stop` ended it with exit 0.
**Not verified:** the committed Dockerfile's own `deps` stage and `ci`'s build (the push next); Fly's builder and the image on Fly (slices 8b and 8c).
**Decisions and questions:** No worker entry until its first job (ADR-024's second process group then). The image runs as `node` with no root step, unlike Tadayo's. `.nvmrc` stays a major; the image's patch moves by hand. ADR-034 waits for the founder's answer with this PR.
**Next:** Push, `ci` green, open the PR, a fresh review (section 1.2).

#### 2026-12-08 01:36 UTC · api · api/st0-image · PR #17
**Did:** Recorded PR #17's two fresh reviews of `29edd0d` and fixed or answered every finding (section 4.1; `docs/plans/stage-0-image.md`, "Review"):
- ADR-034 and `docs/TECH-DESIGN.md` section 10's `app` row reverted here, for their own docs PR (`api/st0-adr-034`), as `docs/MILESTONES.md` "Lanes" asks of rulebook documents.
- A root `.dockerignore` of `*`, so a builder that reads only the root's file sends nothing; `**/.*` in the image's allowlist.
- Both stages `--platform=linux/amd64` (the builder's warning silenced by a `# check=` directive), and the install runs the checked `@pnpm/exe.linux-x64` binary by its path.
- `src/main.ts` renamed `server.ts`, ADR-024's name; its errors say "server:".
- `scripts/image.ts`: the user, entrypoint and command pinned; no stray file or dotfile outside `node_modules`; dev tools looked for in every `node_modules`, not only pnpm's store (a planted `node_modules/vitest` passed the old check); each run inside the image time-limited, with a larger buffer.
- `image.test.ts`: each stage's exact instructions, every manifest copied before the install, side-effect imports, no `ENTRYPOINT`, the root `.dockerignore`, `strayFiles` and `devToolPaths`.
**Why:** CLAUDE.md's loop: every review finding fixed or answered before the founder's approval.
**Verified:** in the session: `services/api` 75 tests (`image.test.ts` 15; five new planted mutations caught), `test:db` 103 and `test:privacy` 33 on a fresh Postgres 17.11, lint, format, copy lint, typecheck. The image rebuilt from the session's copy: `check` passes; eleven broken images refused; run against Postgres, `/v1/health` 200, `/v1/auth/code` 202, `docker stop` exit 0.
**Not verified:** `ci` on this commit (the push next); Fly's builder and the image on Fly (slices 8b and 8c).
**Decisions and questions:** Answered, not changed: `@types` matched by name fails closed; the staff-grant script and `migrate.ts` ship on purpose; the late signal handlers suffice under Fly's init. The base's digest also moves when Docker rebuilds its tag; a scheduled check comes before `prod`.
**Next:** Push, `ci` green, the PR's body, the founder's approval; then ADR-034's docs PR (section 1.2).

#### 2026-12-08 01:37 UTC · api · api/st0-adr-034 · PR none
**Did:** ADR-034 in `docs/DECISIONS.md` (proposed): the `app` workflow's wider triggers and its Android build's second try from Google's copy of Maven Central, as slice 7 built them (PR #16), with two consequences from PR #17's review: the copy serves only that try of the screenshots' APK, never `app-release` or a build a phone installs; and what's left of the risk (no dependency verification, so a tampered artifact could at worst make screenshots on `evidence` lie; no Gradle cache between runs, and a future one never restores a branch's into `main`'s). `docs/TECH-DESIGN.md` section 10: the `app` row rewritten as built, and "What `ci` runs" names the API's image (slice 8a, ADR-024). The text was first in PR #17 (`29edd0d`); its review moved it here.
**Why:** `docs/MILESTONES.md` "Lanes": a rulebook document changes only in a PR of its own (ADR-032's PR #13 is the precedent); guard 1 kept it out of slice 7's CI-configuration PR.
**Verified:** the row against `.github/workflows/app.yml`'s `paths` and `tools/ci/app_steps.py` `TRIGGERS` and `gradle` on `main` at `c99c498`; `python3 tools/ci/journal_check.py --branch`.
**Not verified:** `ci` on this commit (the push next).
**Decisions and questions:** ADR-034 waits for the founder's answer with this PR, which merges after PR #17 (its `ci` line names PR #17's image build).
**Next:** Open the PR, a fresh review, then `main` merged in after PR #17 and the founder's approval (section 1.2).

#### 2026-12-08 01:45 UTC · api · api/st0-adr-034 · PR none
**Did:** Fixed or answered a fresh review of `ba0fd7c` (section 4.1). ADR-034: a third departure recorded (the first job's stricter rule, `gate`); "opt-in" replaced by what holds today (only `app.yml`'s `shots` job builds, its APK never leaves the job) and the rule that keeps the copy from a signed or uploaded build, with the retry made an explicit option before `app-release` exists (slice 10b or slice 10, section 1.2); the retry's time condition (`RETRY_ROOM`); a tampered artifact's build-time code in the residual risk; the cache rule covering `main`'s runs; guard 1's part said exactly; run 47941210265's attempt 1. The `app` row's first-job sentence reworded. Section 1.1 rewritten for this branch. Answered: section 0.7's ADR list gains ADR-034 on its approval.
**Why:** CLAUDE.md's loop: every finding fixed or answered before the founder's approval.
**Verified:** ADR-034 against `tools/ci/app_steps.py` (`gate`, `app_history`, `gradle`, `RETRY_WAIT` 30, `RETRY_ROOM` 15 minutes, the 40-minute deadline) and `.github/workflows/app.yml` (jobs' permissions, `persist-credentials: false`, no secret); `python3 tools/ci/journal_check.py --branch`.
**Not verified:** section 10's new `ci` line can't be checked on this branch: the image's build arrives with PR #17, which merges first. `ci` on this commit (the push next).
**Decisions and questions:** None new.
**Next:** Open the PR, marked not to merge before PR #17; then `main` merged in and the founder's approval (section 1.2).

#### 2026-12-08 03:01 UTC · api · api/st0-ops-scripts · PR none
**Did:** Slice 8b's first PR (`docs/plans/stage-0-ops.md`). `services/api/src/db/tls.ts` pins Supabase's root (`supabase-root-2021.crt`, from Tadayo); `connection.ts` also takes Supabase's session pooler in Paris as `monbro_app.<ref>`, with that TLS. `tools/ops` (`@monbro/ops`): nine scripts for `ops` (`fly-apps`, `bootstrap`, `migrate`, `dev-clock`, `seed`, `keys`, `test-codes`, `staff`, `supabase-probe`), a guard that keeps them on `dev`, `flyctl` limited to four argument lists per token, the app's password as a SCRAM verifier, a redactor on every line. ADR-034 marked approved (PR #19) and listed in section 0.7. Two `docs/LIMITATIONS.md` rows.
**Why:** `docs/plans/stage-0.md` slice 8b; guard 1 splits it, so the workflow (`api/st0-ops`) follows under a freeze.
**Verified:** in the session, on Docker's Postgres 17.11: `services/api` 84 tests (the handshake against `openssl`-made certificates), `tools/ops` 122, `test:db` 122 (`ops.test.ts` 19: the bootstrap's verifier signs in, the dev clock, the seeds, the probe's database layer with five planted openings), `test:privacy` 33; sixteen planted mutations caught; lint, format, typecheck.
**Not verified:** `ci` on this commit (the push next); `flyctl`, Supabase's pooler under the pin with SCRAM only, and the probe's real answers: at the first `ops` runs (`docs/LIMITATIONS.md`).
**Decisions and questions:** The app's URL is built from the admin URL's host, the project and `DEV_DATABASE_APP_PASSWORD`, never typed, and staged on Fly by `bootstrap`; the database scripts read the admin URL for its host only. `dev-clock` runs before `seed` and isn't made over rows (T3). The probe runs from the runner without the service key, so its door checks lean on a key control; the service key's checks come with Storage. The founder's steps 1 to 6 are done (section 1.1).
**Next:** Push, `ci`, open the PR, fresh reviews (section 1.2).

#### 2026-12-08 03:24 UTC · api · api/st0-ops-scripts · PR #20
**Did:** PR #20's review (`docs/plans/stage-0-ops.md` section 6). The probe: REST's root and tables pass only on a 4xx (an empty list is the schema served), a 5xx fails REST and GraphQL, the root's and Storage's checks renamed to what they prove, the Management API's JWT secret held by the redactor (`dataApiChecks`'s `hold`). `flyctl`'s `null` read as no app or no organization. `apiMessage` (`output.ts`) never takes a database's error; `dev-clock` wraps only the clock's own message. `ops.test.ts`'s failing bootstrap checks the stored password is unchanged. The guard's words say what it proves. ADR-035 (proposed) and `docs/TECH-DESIGN.md` section 11's Supabase and Fly rows. A `docs/LIMITATIONS.md` row: push protection refuses token-shaped test strings.
**Why:** Two fresh reviews of `fc779a3` (section 4.1's row): no high, 4 medium, 7 low.
**Verified:** `tools/ops` 127 tests (5 new), `tests/src/db/ops.test.ts` 19 on Docker's Postgres 17.11; a planted bootstrap without `BEGIN` fails the changed test; lint, format, typecheck clean.
**Not verified:** `ci` on this commit; the real answers of Supabase's doors and of `flyctl` (the first `ops` runs).
**Decisions and questions:** Finding 1 (the database not pinned to `dev`): the pin goes in PR 2's `tools/ci/ops_steps.py`, which needs `monbro-dev`'s project reference from the founder (public, in its `supabase.co` address). The access token answered, not replaced: it sits beside the stronger admin URL. The admin URL stays in every database script for the pooler's host.
**Next:** Push, `ci`, then the founder's approval by decision card (section 1.2).

#### 2026-12-08 03:42 UTC · api · api/st0-ops · PR none
**Did:** Slice 8b's second PR, CI configuration only (guard 1), under the coordinator's freeze. `.github/workflows/ops.yml`: the nine scripts by hand, one job each in the environment `dev`, each holding only its script's secrets, inputs only as variables, one group `ops-dev`. `tools/ci/ops_steps.py` (from Tadayo's at `9e4fda0`): `check`, `setup-flyctl` (0.5.28 by SHA-256), `run`, which refuses any `SUPABASE_PROJECT_REF` but `monbro-dev`'s (`DEV_PROJECT_REF`, PR #20's review, finding 1). `ops_steps_test.py`, 38 tests. ADR-035 marked approved (PR #20). A `docs/LIMITATIONS.md` row on reading flyctl's releases from the session.
**Why:** `docs/plans/stage-0.md` slice 8b: `ops` migrates, seeds and probes `dev`; PR #20 holds the scripts.
**Verified:** `python3 tools/ci/ops_steps_test.py` (38, the YAML test against PyYAML included) and every `tools/ci` test; actionlint, yamllint (`.yamllint.yaml`) and zizmor `--offline` clean; flyctl 0.5.28's tarball hashed to the release's checksums file's value; `apps list`, `orgs list`, `apps create` and `secrets import` read at the tag `v0.5.28`; guard 1 passes.
**Not verified:** `ci` on this commit; the workflow on GitHub (it runs only from `main`, after the merge); `psql` on the `ubuntu-24.04` runner (its image lists PostgreSQL 16, whose libpq reads `PGREQUIREAUTH`): `ops bootstrap`'s first run shows it.
**Decisions and questions:** `node-version: '26'` as `ci.yml` has it, not `.nvmrc` as Tadayo's; `command`, `number` and `role` are free-text inputs, since a choice input always holds a value and every other script would refuse it; the scripts check them. The founder gave `monbro-dev`'s reference (public) at 03:33 UTC.
**Next:** Push, `ci`, open the PR, a fresh review (section 1.2).

#### 2026-12-08 03:52 UTC · api · api/st0-ops · PR none
**Did:** The `ops` PR's review. `ops.yml`'s and `ops_steps.py`'s words: a newer waiting run cancels the one before it, so each script starts once the last has finished (section 1.2); "runs from main" is what reached `main`, reviewed by process (ADR-013), not by GitHub. `run` names a padded `SUPABASE_PROJECT_REF` as padded, still running nothing. The T58 audit row's brackets. A follow-up in section 1.2: pin the pooler's host so only `bootstrap` holds the admin URL; `FLY_NO_UPDATE_CHECK`.
**Why:** Two fresh reviews of `2d9260f` (section 4.1's row): no high or medium, 7 low.
**Verified:** `ops_steps_test.py` 39 tests; actionlint, yamllint, zizmor clean. flyctl 0.5.28's `update.Check` returns false when its output isn't a terminal (`internal/update/update.go`), and `fly.ts` gives it pipes; its in-place upgrade needs the binary under `~/.fly` (`CanUpdateThisInstallation`), and `HOME` is an empty folder.
**Not verified:** `ci` on this commit; the workflow on GitHub (from `main`, after the merge).
**Decisions and questions:** Answered, not changed: the admin URL in the five database jobs (they read its host; a change to `tools/ops` first, so a follow-up); `number` stays free text (a choice always holds a value every other script would refuse; `DEV_TEST_CODES` holds made-up numbers, and the input's description says a position); `SCRIPTS` restates `run.ts`'s variables, and a missing one fails safe, named by `readVariables`. A required reviewer on `dev` is the founder's option, offered in the PR.
**Next:** Push, `ci`, open the PR, the founder's approval (section 1.2).

#### 2026-12-08 03:53 UTC · api · api/st0-ops · PR #21
**Did:** PR #21 opened at `03bd7f3`; its number in section 4.1's row and section 1.2.
**Why:** The journal names the PR it records (CLAUDE.md, "The journal", step 5).
**Verified:** `journal_check.py --branch` and `--all`; guard 1.
**Not verified:** `ci` on this commit.
**Decisions and questions:** None.
**Next:** `ci`, then the founder's approval by decision card (section 1.2).

#### 2026-12-08 04:38 UTC · api · api/st0-ops-probe · PR none
**Did:** Recorded PR #20's and PR #21's merges, `ci` on `main` at `07bd9b7` (run 47983449281), and `ops`'s runs on `dev` (`docs/plans/stage-0-ops.md` section 7): the three Fly apps, `monbro-dev` bootstrapped, migrated and given its dev clock, the keys and test codes staged on Fly, the first test number granted admin. The probe failed 15 of 24 checks, twice: REST's tables and GraphQL answered 503. `tools/ops/src/supabase-probe.ts` `noSchemaCache`: PostgREST's 503 `PGRST002` at REST and GraphQL passes, saying so; `reportLine` prints a passing check's note; tests. A `docs/LIMITATIONS.md` row; two earlier rows confirmed. Plan sections 2, 4 and 7.
**Why:** With the Data API off, Supabase leaves PostgREST running on a stand-in schema list naming no schema, so it has no schema cache and answers `PGRST002` to every request: the closed door, which the probe's rule from PR #20's review ("a 5xx proves nothing") failed. Only that exact answer passes; any other 5xx still fails.
**Verified:** Each `ops` run's job log (ids in the plan). PostgREST 16.7 in Docker on the session's Postgres, its schema list `pg_pgrst_no_exposed_schemas`: 503 `PGRST002` to a table, the root and `/rpc/graphql`. `tools/ops` 134 tests; two planted mutations caught (the status widened to any 5xx; the exception off at REST and GraphQL); lint, format, typecheck; `journal_check.py --branch` and `--all`.
**Not verified:** The probe on `dev` with this change: `ops` runs only from `main`, so after the merge.
**Decisions and questions:** Changing a check after it failed needs its reason in the open: the earlier test's 503 now names `PGRST001`, PostgREST's other 503, so a 503 that proves nothing still fails; the PR says why. Supabase's workaround for the log noise (an empty schema as `authenticator`'s list) isn't taken: it would add a schema list the probe refuses.
**Next:** Push, `ci`, a fresh review, the PR, the founder's approval; then `ops supabase-probe` on `main` (section 1.2).

#### 2026-12-08 04:47 UTC · api · api/st0-ops-probe · PR none
**Did:** The fresh review of `db565f7` (`docs/plans/stage-0-ops.md` section 8). `tools/ops/src/supabase-probe.ts`: `probeChecks` runs the settings, the database and the doors in order and tells the doors whether every check before them passed; PostgREST's 503 `PGRST002` counts as closed only then; a failing 5xx names PostgREST's code; the settings check says whether the list is empty or the stand-in; `door` takes the PostgREST flag at every call. `run.ts` calls `probeChecks`. Tests. Documents reworded.
**Why:** The reviewer showed an open PostgREST without a cache answers the same `PGRST002`, so the answer alone proves nothing; with no list exposing a schema, it does. And the previous entry overstated two facts: `dev`'s 503s carried no printed code, so `PGRST002` there is inferred from Supabase's documents and the reproduction, not seen; and `tools/ops` had 131 tests (`supabase-probe.test.ts` 25), not 134.
**Verified:** `supabase-probe.test.ts` 32 tests, `tools/ops` 138; five planted mutations caught (the status widened; the exception off; the doors told the settings were closed whatever they said; the exception ignoring them; any code printed); lint, format, typecheck; `journal_check.py --branch` and `--all`.
**Not verified:** `dev`'s code, and the probe passing there: after the merge, from `main`.
**Decisions and questions:** Not taken: a second ask after a pause, all doors answering `PGRST002`, Supabase's empty-schema workaround (plan section 8). Relaxing a check after it failed is put to the founder as a decision in the PR.
**Next:** Push, `ci`, open the PR, the founder's approval; then `ops supabase-probe` on `main` (section 1.2).

#### 2026-12-08 04:50 UTC · api · api/st0-ops-probe · PR #23
**Did:** PR #23 opened at `ac60f9d`; its number in section 4.1's row and section 1.2.
**Why:** The journal names the PR it records (CLAUDE.md, "The journal", step 5).
**Verified:** `ci` green on `ac60f9d` (run 47989284111); `journal_check.py --branch` and `--all`; guard 1.
**Not verified:** `ci` on this commit.
**Decisions and questions:** None.
**Next:** `ci`, then the founder's approval by decision card (section 1.2).

### 3.3 app lane

#### 2026-12-08 01:12 UTC · app · app/st0-handoff-0 · PR #18
**Did:** Opened [PR #18](https://github.com/beurni2/Mon-bro/pull/18) through REST from `.github/pull_request_template.md`, with the review's findings and the evidence links; assigned it to the founder (a review request answers 422, as the founder authors the PRs). Put five contact sheets of the frames and sheets on `evidence` under `app/st0-handoff-0/cbfde9f/design/` (commit `e197c57`). Section 1.3 and PR table 4.2 rewritten with the number.
**Why:** CLAUDE.md, "The journal", step 5: the PR's number in its row.
**Verified:** `ci` green on `cbfde9f` (run 47960004572; `app` skipped its jobs at its gate, as no app exists); `python3 tools/ci/journal_check.py --branch`. I looked at the buyer contact sheet.
**Not verified:** `ci` on this journal-only commit (next push).
**Decisions and questions:** None.
**Next:** section 1.3, step 1 (the founder's approval of PR #18).

#### 2026-12-08 01:08 UTC · app · app/st0-handoff-0 · PR none
**Did:** Recorded a fresh subagent's review of `fb7a07f` (it read the branch, re-ran the naming script, diffed both unpacked deliveries against the zips) and fixed or answered every finding.
- Must-fix, fixed: handoff 1's D3 (hours "08:00") moved from M20 / Fiche to M01 / Première boutique, where F22 shows it.
- Should-fix, fixed: D6 in `docs/design/handoff-0/check.md` (every amount puts U+202F before "F"; T48 wants U+00A0); the shared block's lines about the app thread and the handoffs, and FQ30 in its list; T50's row back to `planned`; the differences listed for the next handoff (section 1.3); section 0.8's two departures (one PR for two deliveries, full-length frames); the stale READMEs raised for the founder; handoff 0's D3 on B21 / Minimum non atteint and M15 / Minimum non atteint.
- Nits, fixed: the naming script moved into `docs/design/handoff-0/check.md` (no script in `docs/design/`); project-file paths replaced by provenance; handoff 1's Studio line restored; the font claim narrowed to what was checked; "Next" steps exact; FQ30's default now "Alloué au Plan d’offre", after spec §09; the LIMITATIONS row's minutes; the plan's slice 12 row. Answered: commit `7d4c8c8`'s message lost a path to the shell, and it's pushed, so the squash-merge message is written clean; a contact sheet goes on `evidence` before the PR.
**Why:** `docs/GITHUB.md` step 3; CLAUDE.md, "How you work", step 6.
**Verified:** `python3 tools/ci/journal_check.py --branch`; the inventory's 287 rows recounted; 202 of 202 amounts in handoff 0's HTML carry U+202F before "F" (a count over `editable/*.html`).
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** FQ30's default changed before anyone answered it. The READMEs: a question for the founder in the PR (an ADR-021 amendment), not an edit.
**Next:** section 1.3, step 1.

#### 2026-12-08 00:54 UTC · app · app/st0-handoff-0 · PR none
**Did:** Named handoffs 0 and 1's files by `docs/DESIGN-HANDOFF.md`'s naming rule: 84 frames into `design/reference/screens/` and 22 sheets into `components/`, copied from the delivered PNGs. Marked 77 states in `design/reference/INVENTORY.md` (`received 0` or `received 1`, with the file and frame; S01 / Connexion and S01 / Bureau stay `built`, now naming their files), wrote the checks' differences into the rows they touch, and rewrote the counts. Wrote `docs/design/handoff-0/check.md` and `docs/design/handoff-1/check.md` from the api thread's drafts with what this PR did and every file's hash, and `docs/design/handoff-1/brief.md` (the text the founder pasted). FQ30 (the stock pool's French label, handoff 1's D4). The T50 row.
**Why:** `docs/plans/stage-0.md` slice 12; `docs/DESIGN-HANDOFF.md`, "How frames come back", steps 3 to 5; ADR-021.
**Verified:** `docs/design/handoff-0/tools/place.py` (run from the repository root) asserted every PNG is exactly twice its artboard in `manifest.json`; every title's slug matched an inventory row (77 rows, none missing, no state added); the inventory's status counts recounted from the rows (287). I looked at B01 / Nouvel invité and B02 / Numéro: Source Sans 3, the brand's wordmark, the tokens.
**Not verified:** a render of the HTML through Playwright, as the delivered PNGs already match their artboards; a pixel contrast check (the tokens' pairs were measured in the starter pack).
**Decisions and questions:** the delivered PNGs are copied rather than re-rendered, so no font can be substituted; the frames stay full-length (handoff 0's D5). FQ30, reserved through the coordinator, default "Réservé au Plan d’offre". `design/reference/screens/README.md`, `components/README.md` and `claude-design/README.md` still say "nothing yet": ADR-021 lets only the inventory change there, so they're left as they are.
**Next:** push, `ci`, the PR and its review (section 1.3, step 1).

#### 2026-12-08 00:54 UTC · app · app/st0-handoff-0 · PR none
**Did:** Unpacked Claude Design's deliveries for handoffs 0 and 1, as they arrived, into `design/reference/claude-design/handoff-0/` and `handoff-1/` (`docs/DESIGN-HANDOFF.md`, "How frames come back", step 2, in its own commit). Recorded the app thread's session checks in `docs/LIMITATIONS.md`, and the app lane's start in section 1.3 and `docs/PROGRESS.md`.
**Why:** `docs/plans/stage-0.md` slice 12; ADR-021 (deliveries stay as they arrived).
**Verified:** `sha256sum` of both zips in the project's files: `fb56980045233ffbe2f4bf09c8d91fbb42802104d008fce45b536ddd68031b74` and `7e2b1508ac5dafa3544666934d9feaaef005b50354a02aa432c030f3fcdce960`, the api thread's values; 100 and 133 files unpacked, no symbolic links. A `git commit --allow-empty` without the journal went through (the hook isn't loaded; undone, never pushed).
**Not verified:** None.
**Decisions and questions:** Handoffs 0 and 1 come in through one design PR, since both arrived before either reached `main` and both touch the inventory; the plan's section 3 names two branches.
**Next:** name the frames and sheets, mark the inventory and write the checks (section 1.3, step 1).

### 3.4 web lane

#### 2026-12-07 13:20 UTC · web · web/st0-shells · PR none
**Did:** Stage 0's slice 9 for the web lane (`docs/plans/stage-0-web-shells.md`). `apps/site`: the placeholder home, the legal and support pages' places (`/conditions`, `/confidentialite`, `/aide`, FQ28) without text (FQ22), a 404; `apps/studio`: S01 / Connexion (phone code, TOTP second factor and its enrolment; spec §32, T21) and S01 / Bureau (ux §19, §27), the rail (FQ8's default), sign-out, the session in `__Host-` HttpOnly cookies refreshed by `proxy.ts`; both with nonce-based CSP, the tokens, Source Sans 3 served locally, copy in `strings/` (ADR-028). `tools/lint/no-inline-copy.js` and its wiring in `eslint.config.js` (ADR-028's slice 9 rule). `pnpm-workspace.yaml` lists both apps; `.gitignore` ignores their Playwright output and `next-env.d.ts`. `design/reference/INVENTORY.md`: S01 / Connexion and S01 / Bureau "built from spec". FQ28, five `docs/LIMITATIONS.md` rows, `docs/PROGRESS.md`'s web section.
**Why:** `docs/plans/stage-0.md` slice 9 (web); `docs/MILESTONES.md`, Stage 0, "The web apps".
**Verified:** in the session, Node 26.14.0, pnpm 12.26.0: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm lint:copy` (3 string files, 0 findings) all exit 0; `python3 tools/ci/ci_steps.py unit` (Studio 24 tests, site 25, with every other package's), `install`, `audit` (production: 0 advisories), `web` (both builds) and `web-smoke` (Studio 19 passed, site 5 passed, each with axe's WCAG 2.2 A/AA and no sideways scroll at 390, 320, 390 with 200 % text and 1280); `python3 tools/ci/journal_check.py --branch`. I looked at the screenshots: the first run's 6 failures (narrow overflow, a duplicated heading, a non-staff message lost on re-render, invalid `calc()` type sizes) are fixed.
**Not verified:** `ci` on GitHub (next push), including `playwright install chromium` on the runner. Studio against `dev`: no API exists yet (slices 5, 6, 8b). Real TOTP apps scanning the QR code, and a screen reader: the founder can try them once `dev` exists. The journal hook: it doesn't fire in this session (`docs/LIMITATIONS.md`).
**Decisions and questions:** FQ28 (reserved through the coordinator), default: three pages. `docs/LIMITATIONS.md`: the hook and CodeRabbit not loaded in this session; Next's telemetry; pnpm's release-age rule; Playwright 1.63.0 pinned to the session's Chromium; nonces need pages rendered per request. No ADR.
**Next:** `git push -u origin web/st0-shells` and wait for `ci`; done when it's green, then the screenshots go to `evidence` and the PR opens (section 1.4, "Next, in order", steps 2 and 3).


#### 2026-12-07 13:45 UTC · web · web/st0-shells · PR none
**Did:** Recorded the three independent reviews of `a363ce8` (general, privacy and security, screens), run by fresh subagents before the PR opens, and fixed or answered every finding; the PR's Review section lists each one.
- General (0 must-fix, 7 should-fix, 10 nits). Fixed: only UNAUTHENTICATED or a missing installation cookie ends the session in `apps/studio/proxy.ts`; no prefetch bypass of either proxy; synthetic numbers (T60); dates as FQ29's default (`src/format.ts`); Next's and React's hooks lint (ADR-029); `accessibilityLabel` and `accessibilityHint` in the copy rule; `tools/lint/` in section 0.3; a test that the page uses the refreshed token (`e2e/api-front.ts`); smaller ones in the PR. The 13:20 entry's slips: the commit was at 12:58 UTC, 16 states were shot, `units.test.ts` ran 19 tests. Answered: the stale cookie after a 401; slice 10 takes the smoke output and `--with-deps`.
- Privacy (0 must-fix, 2 should-fix, 4 nits). Fixed: `?motif=constructor` answered 500; HSTS. Answered: the number in the step cookie (sealing it needs a key, proposed before `dev`); two questions the api lane has answered (section 1.4, step 6).
- Screens (3 must-fix, 6 should-fix, 5 nits). Fixed: the rail's focus ring; typed input kept; availability in words (T49); ux §03's status panels; a loading skeleton; every missing state shot; the narrow "Menu"; the QR's and key's colours and font; copy and spacing. Answered: the hairlines are handoff 0's; pictograms wait for its delivery in the repository; "Aide et contact" waits for the founder's contacts (FQ28 amended).
**Why:** `docs/GITHUB.md` steps 3 to 5; CLAUDE.md, "How you work", step 4.
**Verified:** `pnpm lint`, `typecheck`, `format:check`, `lint:copy` (0 findings), `pnpm -r run test` (Studio 25, site 26), Studio's 35 and the site's 5 smoke tests with axe; I looked at the new screenshots.
**Not verified:** `ci` on this commit (next push). Studio against `dev`.
**Decisions and questions:** FQ28 amended (the support page's text). HSTS: `includeSubDomains` on Studio only. No ADR.
**Next:** push, `ci`, the screenshots to `evidence`, then the PR (section 1.4, steps 1 to 3).


#### 2026-12-07 13:40 UTC · web · web/st0-shells · PR #8
**Did:** Opened PR #8 from `.github/pull_request_template.md`, with the plan, the reviews' answers and the evidence links, assigned to the founder. Its row in section 4.3 now has its number and evidence; section 1.4 rewritten.
**Why:** CLAUDE.md, "The journal", step 5: the PR's number in its row.
**Verified:** `python3 tools/ci/journal_check.py --branch`. The screenshots of `a90d0db` are on `evidence` (`web/st0-shells/a90d0db/web/`, commit `8edc05f`); this commit changes only the journal.
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** A correction: the previous entry's heading says 13:45 UTC, but its commit (`a90d0db`) was made at 13:37 UTC.
**Next:** `ci` green, then tell the founder PR #8 is ready (section 1.4, steps 1 and 2).

#### 2026-12-07 15:53 UTC · web · web/st0-studio-frames · PR none
**Did:** Studio from handoff 1's F46 and F47, with PR #9's contract and the shared formatter (`docs/plans/stage-0-web-studio-frames.md`).
- `apps/studio/app/connexion/`: F46's layout (forest panel and steps, then each step's cards); the verified number's card at the second factor; one code input over six cells (`forms.tsx` `CodeField`); "Vérifier et ouvrir Studio"; the help in place. `installation_id` on all four sign-in calls; FORBIDDEN (and a `signed_in` answer) ends the sign-in at `?motif=refus` keeping nothing; the sign-out of a non-staff session is gone. The refusal copy moved to `src/steps.ts`; the second factor's cookie keeps the number's last two digits.
- `apps/studio/app/(studio)/`: F47's rail with its pictograms (`app/icons.tsx`), head, "Démonstration" badge on the mock, queue tiles and market card; the loading skeleton follows.
- Dates from `@monbro/domain/format` (`next.config.ts` `transpilePackages`, a dev dependency); `Referrer-Policy: same-origin`; `e2e/api-front.ts` records each body's `installation_id`.
- Tests rewritten for the new copy and fixtures (`second_factor_enrollment`, FORBIDDEN), five new smoke tests; `design/reference/INVENTORY.md` (S01's two states "built"), `docs/PROGRESS.md`, a `docs/LIMITATIONS.md` row, the plan.
**Why:** the coordinator's notes of 7 December: handoff 1's Studio frames and D5 are the web lane's; PR #9 merged (`ae54939`); PR #7's formatter (section 1.4's former steps 4 and 5).
**Verified:** Node 26.14.0: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm lint:copy` (3 files, 0 findings); Studio's 29 unit tests; Studio's 40 smoke tests with axe and the no-sideways-scroll check, against the mock through the test front; `python3 tools/ci/ci_steps.py unit`, `web` and `web-smoke`; `python3 tools/ci/journal_check.py --branch`. I looked at every screenshot at 1280, 390, 320 and 200 %, and at F46 and F47 beside the 1280 ones: fixed a narrow grid row that left a gap under the bar, the second factor's label weight, and the next-cell cue on a full code.
**Not verified:** `ci` on GitHub (next push). Studio against `dev` (slices 5, 6, 8b). A real authenticator app, a screen reader, and a slow phone posting before hydration.
**Decisions and questions:** D5, for the founder to overrule: the digits show, not F46's dots; F46's wrong-code line, then the tries left before the lock. The help is a disclosure. The badge shows only on the mock. `Referrer-Policy: same-origin` (`docs/LIMITATIONS.md`). No ADR, no FQ.
**Next:** the independent review, then push and the PR (section 1.4, steps 1 and 2).

#### 2026-12-07 16:25 UTC · web · web/st0-studio-frames · PR none
**Did:** Fixed or answered the three independent reviews of `c5a32ff` (general: 0 must-fix, 4 should-fix, 7 nits; privacy and security: 0, 1, 2; screens: 1, 6, 7).
- The code field (`app/connexion/forms.tsx` `CodeField`): it holds its own value, so a code typed before the scripts load survives them; the caret stays at the end; digits typed or pasted into a full field start a new code (`src/steps.ts` `nextCode`), so after a wrong or expired code the next one goes in (the must-fix: it kept "000000" and a resend spent a try); `maxLength` 64, so a pasted message keeps its digits.
- A locked account (TOTP_INVALID with 0 tries left, or RATE_LIMITED) says so, its field and button disabled (`StepResult.locked`).
- `src/sign-out.ts` `endSession`: every way out revokes the session at the API before the cookies go; a `signed_in` answer to a Studio code is revoked; the overview's 401 and 403 go to `app/deconnexion/route.ts`, which ends the session and shows the sign-in with why (the overview's "Accès refusé" panel and its copy are gone: a 403 there means no Studio role left).
- Styling (`app/globals.css`): the waiting resend dashed with F07's clock; buttons bold, the secondary edge 1 point; the key wraps between its groups; cream, not sunshine, on the rail; the market's numbers aligned; one critical frame on a wrong code, critical when focused; the help's chevron; the title's gap 12 points; step 2's destination in secondary text; no full stop after "Code envoyé au +226 •• •• •• 01"; dead rules gone.
- The "Démonstration" badge whenever the data are the mock's (`src/config.ts` `showsFixtures`).
- `design/reference/INVENTORY.md`: four S01 / Connexion states F46 doesn't draw, "built from components"; the plan's "For the next handoff"; section 0.8's D5 line; the 2.6 row; `docs/PROGRESS.md` (the api lane may make `installation_id` required).
**Why:** CLAUDE.md, "How you work", step 6: every finding fixed or answered before the PR.
**Verified:** Node 26.14.0: `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `pnpm lint:copy` (0 findings); Studio's 34 unit tests; Studio's 44 smoke tests with axe after `pnpm build`. The three new code-field tests fail on `c5a32ff`'s `forms.tsx` and pass on this one. I looked at the locked, wrong-code, waiting-resend, enrolment at 320 and rail-focus screenshots.
**Not verified:** `ci` on GitHub (next push). A real phone's slow load and caret; Studio against `dev`.
**Decisions and questions:** Answered, not changed: the status panels' pictograms wait for handoff 0's "12 / Retours d'état" in the repository (app lane, slice 12); frame values outside the tokens are kept, listed in the plan for Claude Design; F46 and F47 reach the repository with the app lane's design PR, which the PR says. No ADR, no FQ.
**Next:** push, evidence and the PR (section 1.4, step 1).

#### 2026-12-07 16:26 UTC · web · web/st0-studio-frames · PR none
**Did:** Typed the held-scripts smoke test's `release` as `() => void` (`apps/studio/e2e/signin.spec.ts`), which `ci`'s lint refused on `d6d9713` (`@typescript-eslint/no-invalid-void-type`). The plan lists one more difference from F46: a field's message in body text, where F46 sets it at 14 points. Section 1.4's time.
**Why:** `ci` run 47866218510 failed its `node` job on that line: I had edited the test after my last local lint run.
**Verified:** `pnpm lint`, `pnpm format:check`, `pnpm typecheck`; the edited smoke test passes. `d6d9713`'s screenshots are on `evidence` (`web/st0-studio-frames/d6d9713/web/`, commit `7a8178f`); this commit changes no app code.
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** None.
**Next:** `ci` green, then the PR (section 1.4, step 1).

#### 2026-12-07 16:34 UTC · web · web/st0-studio-frames · PR #11
**Did:** Opened PR #11 from `.github/pull_request_template.md`, with the plan, the three reviews' findings and answers, and the evidence links, assigned to the founder. Its row in section 4.3 now has its number and evidence; section 1.4 rewritten; `docs/PROGRESS.md` names it.
**Why:** CLAUDE.md, "The journal", step 5: the PR's number in its row.
**Verified:** `ci` run 47866592929 on `74a6e34`, every job green; `python3 tools/ci/journal_check.py --branch`. This commit changes only the journal and `docs/PROGRESS.md`.
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** None.
**Next:** `ci` green, then tell the founder PR #11 is ready (section 1.4, steps 1 and 2).

#### 2026-12-07 17:08 UTC · web · web/st0-web-ci · PR none
**Did:** Slice 10, the `web` workflow, a CI-configuration branch (T58):
- `.github/workflows/web.yml`: on a push that changes `apps/site/**`, `apps/studio/**`, `packages/**`, the workflow or its script (not `evidence`), and by hand. Job `shots` (read-only) runs the touched apps' smoke tests and uploads their screenshots; job `publish` (`contents: write`, the only one) pushes them to `evidence`. Actions pinned to commit SHAs: `checkout` v7.0.1 and `setup-node` v7.2.0 as `ci.yml`, `upload-artifact` v7.0.2 (`cf430e0`), `download-artifact` v8.0.2 (`9000827`), read from their release pages on 7 December 2026.
- `tools/ci/web_evidence.py` (`shoot`, `publish`) and `tools/ci/web_evidence_test.py` (23 tests).
- Section 1.1's how-to line for the workflow; section 1.4; the T58 row.
**Why:** `docs/plans/stage-0.md`, slice 10; `docs/TECH-DESIGN.md` section 10's `web` row. The coordinator's freeze holds since 16:57 UTC.
**Verified:** `python3 tools/ci/ci_steps.py tools-tests` (every `tools/ci/*_test.py`, `web_evidence_test.py`'s 23 included); `actionlint` 1.7.12, `yamllint` 1.38.0 (`.yamllint.yaml`), `zizmor` 1.33.1 offline and pedantic on `web.yml` and `ci.yml`: no findings; guard 1 (`ci_config_guard.py`) passes; `web_evidence.py shoot` by hand ran both apps' smoke tests (site 5, Studio 44 passed) and `publish` pushed 118 screenshots, 8 contact sheets and the README to a local bare repository standing in for `evidence`.
**Not verified:** the workflow on GitHub: whether it accepts the workflow file from this session, `playwright install chromium` and ImageMagick on `ubuntu-24.04`, and the push to `evidence` with the job's token (next push).
**Decisions and questions:** "The touched pages" read as the touched apps: each app's smoke tests shoot every state, and the evidence branch keeps only the touched apps per run. Each state at 390, 320, 200 % and 1280, as the smoke tests already shoot them (section 10 asks for 390 and 1280). The plan goes in the PR, not `docs/plans/`, which guard 1 keeps out of this branch. No ADR, no FQ.
**Next:** push, `ci` and `web` green, then the review (section 1.4, steps 1 and 2).

#### 2026-12-07 17:25 UTC · web · web/st0-web-ci · PR none
**Did:** Fixed or answered every finding of the independent review of `e845d9e` (a fresh subagent: 0 blockers, 4 should-fix, 6 nits), and one seen in that run's evidence:
- The writing job no longer runs ImageMagick: `shoot` makes the sheets and README in `shots`; `publish` first `check`s the artifact; `montage` reads each input as `png:`; git reads no global or system configuration.
- The race test lets another clone push between the publish's fetch and its push.
- A branch's apps are those it touched since it left `origin/main`, so a cancelled run or a merge of `main` changes nothing; the push's `before` only on `main`.
- `publish` fetches `evidence` with `--depth=1 --filter=blob:none` and a sparse checkout of the run's folder.
- Nits: trigger paths add the root package files, `tsconfig.base.json`, `.nvmrc`, `ci_steps.py`, `toolchain.py` (tested both ways); every app's tests run before a failure fails, whose output goes to the artifact `web-failure`; no wait after the last attempt, a failed fetch retried; `gates/…` branches refused; a test that `publish` installs nothing.
- The contact sheets had no labels (`-label` came after the images); now first, tested by `Sheets`.
- `docs/LIMITATIONS.md`: the workflow push accepted; no ImageMagick on the runner, confirmed; a new row on ImageMagick reading by content.
- Section 1.4, the T58 row, section 4.3's row.
**Why:** `docs/GITHUB.md`, the review step.
**Verified:** 34 tests pass; adding `--force` to the push, dropping the sparse checkout, or putting the labels after the images each fails one; `actionlint`, `yamllint`, `zizmor` (pedantic): no findings; `shoot` by hand (site 5, Studio 44 passed) and `publish` to a local bare repository: 128 files, labels visible; `identify` ran the SVG delegate on SVG text named `x-390.png`, and refused it as `png:x-390.png`.
**Not verified:** this commit on GitHub (next push); `workflow_dispatch` before `main`. The reviewer couldn't check the action SHAs; they came from each release's page and resolved in run 47875054820.
**Decisions and questions:** `docs/TECH-DESIGN.md` section 10 names three trigger paths; the workflow adds the files that change what is built, and the next web PR aligns the row. No ADR, no FQ.
**Next:** push, then wait for PR #10 (section 1.4).

#### 2026-12-07 17:42 UTC · web · web/st0-web-ci · PR none
**Did:** Fixed or answered the second review (a fresh subagent on `4059697`: 0 blockers, 3 should-fix, 6 nits):
- The link tests use a link to a real PNG and an app folder that is a link.
- A refused push prints git's reason.
- `shots` checks out with `filter: blob:none`, so `evidence`'s screenshots aren't downloaded (`ci.yml`'s `guards` job still downloads them: for a later CI PR).
- Nits: screenshot names and branch segments can't start with a dot or a dash; a sheet needs its app's screenshots; `publish` writes the README itself and refuses one in the artifact, and any file over 20 MiB; tags are refused (`GITHUB_REF_TYPE`); new tests for the shallow, blobless fetch, the `png:` prefix (a GIF named `a-390.png`), `main()`'s environment, no `: write` outside `publish`, and the whole log.
- Answered: a branch `x/<sha7>/web` made after `x` was deleted would nest in `x`'s old folder; that needs push rights to this repository already, and nothing is overwritten unless the same commit is shot.
- Section 1.4 (PR #10 merged), the T58 row, section 4.3's row.
**Why:** `docs/GITHUB.md`, the review step.
**Verified:** 40 tests pass; each mutation the reviewer tried (no `S_ISREG`, `os.stat` for app folders, no `--depth=1`, no filter) and no `png:`, `GITHUB_REF` for `GITHUB_REF_NAME`, no sheet check, now fails a test; `actionlint`, `yamllint`, `zizmor` (pedantic): no findings; `publish` of the session's 118 real screenshots and 8 sheets to a local bare repository. On GitHub at `4059697`: `ci` and `web` green, see section 1.4.
**Not verified:** this commit on GitHub (next push), including whether `checkout` v7.0.1 takes `filter`.
**Decisions and questions:** None.
**Next:** push, merge `main`, push, then the PR (section 1.4).

#### 2026-12-07 17:48 UTC · web · web/st0-web-ci · PR #12
**Did:** Merged `main` at `b0702a3` (the api lane's PR #10) into this branch as `0d51640`, the journal rebuilt from both sides (section 1.1's `web` line kept with `main`'s "to be written" line less the `web` workflow; the T58 row with this branch's additions, T59 and T60 as `main` has them). Opened PR #12 from `.github/pull_request_template.md`, the plan in its Plan section, and assigned it to the founder. Section 1.4 and section 4.3's row.
**Why:** The coordinator said PR #10 merged at 17:34 UTC; `CLAUDE.md`, "Git": merge `main` and push at once.
**Verified:** On `0d51640`: `ci` (run 47882178939) and `web` (run 47882178919) green; `checkout` took `filter: blob:none` (its fetch ran with `--filter=blob:none`); `publish` pushed `web/st0-web-ci/0d51640/web/` (127 files, its README written by `publish`). `8d40334`'s runs were cancelled by the merge's push, as the concurrency group says. `journal_check.py --branch` and guard 1 pass.
**Not verified:** this commit on GitHub (next push).
**Decisions and questions:** None.
**Next:** `ci` and `web` green, then tell the founder PR #12 is ready (section 1.4).

#### 2026-12-07 17:57 UTC · web · web/st0-tech-design-web · PR none
**Did:** `docs/TECH-DESIGN.md` section 10's `web` row now says what PR #12 built: the trigger paths (the workspace's root files and the workflow's scripts besides the apps and `packages/`), the apps the branch touched since it left `main`, each state at 390, 320 and 1280 points and with 200% text unless its test names fewer, the contact sheets, and the read-only and writing jobs. `docs/PROGRESS.md`'s web section, stale since PR #11's last commit (guard 1 kept it out of PR #12): PRs #11 and #12 done, the Gate 0 part next, and what slices 8b and 8c need for the web apps (`MONBRO_API_URL` for Studio). Section 1.1's `web` line and the T58 row now say the workflow is on `main`; section 1.4; section 4.3's row.
**Why:** PR #12 named this change for the web lane's next PR; rulebook documents change only in their own PRs (`docs/MILESTONES.md`, "Lanes").
**Verified:** the row against `.github/workflows/web.yml` and `tools/ci/web_evidence.py` on `main` (`SHARED`, `WIDTHS`, `diff_base`); `ci` (run 47883939023) and `web` (run 47883939132) green on `b223a6e`, and `evidence` holds `main/b223a6e/web/` (127 files); Prettier on the changed documents.
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** None.
**Next:** push, `ci` green, the review, then the PR (section 1.4).

#### 2026-12-07 18:04 UTC · web · web/st0-tech-design-web · PR none
**Did:** Fixed or answered the independent review of `defaf27` (a fresh subagent: 0 blockers, 2 should-fix, 5 nits):
- ADR-032 (reserved through the coordinator) records PR #12's three departures from section 10's row: whole apps, four widths, wider triggers. The row cites it, and says that by hand and a shared path shoot both apps, that the workflow's own file triggers it, and that a failure publishes nothing.
- Section 1.1, the web lane's lines: PR #12 in the stage, PRs, `main` and `ci` lines; `evidence`'s web folders; the stale "until it merges" clause gone. `b0702a3` (PR #10) added to the `main` line so that it lists `main` truly; the api lane's other lines left to it.
- Section 1.4: step 3 now names its files and its end, and the lane names the secret; the order in step 1 matches `docs/GITHUB.md`. `docs/PROGRESS.md` gains that step.
- Correction to the 17:57 entry: "Prettier on the changed documents" verified nothing (`.prettierignore` leaves out `docs/`); its "Decisions and questions" should have named the design change, which ADR-032 now does.
- Answered: section 9's "the public pages at 390 and 1280 points" and `docs/GITHUB.md`'s "on pushes that change the web apps" stay; both remain true, only narrower.
**Why:** `docs/GITHUB.md`, the review step; `docs/DECISIONS.md`: a change to `docs/TECH-DESIGN.md` goes through an ADR the founder approves.
**Verified:** the row and ADR-032 against `.github/workflows/web.yml` and `tools/ci/web_evidence.py` (`SHARED`, `WIDTHS`, `touched_apps`, `diff_base`); the section 1.1 figures against `git log origin/main` and `gh api` (PR #12 merged 17:52:21 UTC; `ci` run 47883939023 and `web` run 47883939132 green on `b223a6e`); `journal_check.py --branch` and guard 1 pass.
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** ADR-032, proposed: the founder's approval of this PR approves it.
**Next:** push, `ci` green, then the PR (section 1.4).

#### 2026-12-07 18:07 UTC · web · web/st0-tech-design-web · PR #13
**Did:** Opened PR #13 from `.github/pull_request_template.md`, with its review and checks filled in, and assigned it to the founder. Its number in section 1.4 and section 4.3. Told the api lane, through the coordinator, of a flaky check in `services/api/src/app.test.ts` (line 138: an answer must not contain `zz`, and a random `request_id` sometimes does), which failed `ci` on `defaf27` (run 47884946593).
**Why:** `docs/GITHUB.md`, step 2.
**Verified:** `ci` green on `1ac17e6` (run 47886327190); the failure on `defaf27` read in its log, in a file this branch doesn't touch; `journal_check.py --branch` and guard 1 pass.
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** None.
**Next:** `ci` green, then tell the founder PR #13 is ready (section 1.4).

#### 2026-12-07 18:27 UTC · web · web/st0-studio-cookies · PR none
**Did:** Studio seals its sign-in steps and its session (ADR-033, reserved through the coordinator; `docs/plans/stage-0-studio-cookies.md`):
- `apps/studio/src/seal.ts`: AES-256-GCM through Web Crypto, a fresh 12-byte nonce, the cookie's name as additional data, `v1.<nonce>.<ciphertext>` in base64url; `cookieKey` reads `MONBRO_STUDIO_COOKIE_KEY` (32 bytes), required in production, a public development key only outside production and in local mock mode.
- `src/cookies.ts` seals the three cookies on write and opens them on read; `proxy.ts` opens the session and seals the refreshed one. The installation id stays in clear.
- Tests: `src/seal.test.ts` (9); the smoke tests plant and open sealed cookies with a test key (`e2e/key.ts`, `e2e/helpers.ts` `plant`, `opened`); three new smoke tests; the sign-in test checks the cookie shows neither the number nor the challenge.
- ADR-032 marked approved (PR #13). `docs/PROGRESS.md`'s web section; section 1.4, the T13 row, section 4.3's row.
**Why:** PR #8's privacy review (the 13:45 UTC entry): the step cookie held the whole number, and the session the API's raw tokens, in clear; sealing was to come before Studio goes on `dev` (slices 8b and 8c).
**Verified:** `pnpm --filter @monbro/studio test` (43), `typecheck`, `build`, `test:smoke` (47 passed); `pnpm lint`; Prettier on the changed code. Substrings checked for absence are at least eight characters, so a random sealed value can't hold one by chance.
**Not verified:** `ci` and `web` on GitHub (next push); Studio on `dev` with the real key (slice 8b).
**Decisions and questions:** ADR-033. The secret for the founder to add when slice 8b makes `monbro-studio-dev`: `MONBRO_STUDIO_COOKIE_KEY`, from `openssl rand -base64 32`, as a Fly secret on that app.
**Next:** push, `ci` and `web` green, the review, then the PR (section 1.4).

#### 2026-12-07 18:44 UTC · web · web/st0-studio-cookies · PR none
**Did:** Fixed or answered the independent privacy and security review of `8ce99e0` (a fresh subagent; 0 must-fix, 4 should-fix, 6 nits):
- Should-fix: (1) the development key only when Studio shows the contract's fixtures (`src/seal.ts` `cookieKey` through `src/config.ts` `showsFixtures`), so a real API needs the key whatever `NODE_ENV` says; (2) a synthetic number in `src/seal.test.ts`; (3) ADR-033 now says what sealing doesn't do (a stolen cookie still works until it expires) and what rotation needs after a leak (the API's sessions revoked, or the 12-hour wait); (4) `instrumentation.ts` checks the key and `MONBRO_API_URL` as the server starts.
- Nits: (5) the "no session" smoke tests also check the empty query, no notice, the cookie dropped and no API call; (6) tests for extended and padded values; (7) a clear sign-in step is no step (`e2e/signin.spec.ts`); (8) strict canonical base64url, `v1|<name>` as additional data, the development key refused as a configured key; (9) answered: the key is read at run time and never built in, only the public development key is in the code; (10) a 3,800-character cap, and `proxy.ts` expires a session cookie it can't open.
- Section 1.4, the T13 row, section 4.3's row; `docs/PROGRESS.md` (the startup check, for slices 8b and 8c).
**Why:** The review loop (`docs/GITHUB.md`), before the PR.
**Verified:** `pnpm --filter @monbro/studio test` (50), `typecheck`, `test:smoke` (48 passed); `pnpm lint`; `pnpm format:check`; `pnpm --filter @monbro/studio build` with neither the key nor `MONBRO_API_URL` set. `next start` without the key, then without `MONBRO_API_URL`: each logs the missing setting and answers `/connexion`, `/` and `/robots.txt` with 500 (Next keeps the process up after a failed `register`).
**Not verified:** `ci` and `web` on this commit (next push); Studio on `dev` with the real key (slice 8b).
**Decisions and questions:** `docs/TECH-DESIGN.md` section 11 lists services and where their keys live; this key belongs to no outside service, so the section doesn't change.
**Next:** push, then the PR (section 1.4).

#### 2026-12-07 18:47 UTC · web · web/st0-studio-cookies · PR #14
**Did:** Opened PR #14 from `.github/pull_request_template.md` (the plan, the review's ten findings with their fixes and answers, the secret named), assigned to the founder. Brought `docs/plans/stage-0-studio-cookies.md`'s approach up to date with the review's changes. Section 1.4 and section 4.3's row.
**Why:** `docs/GITHUB.md`: the PR once the slice is complete, reviewed and `ci` green.
**Verified:** `ci` and `web` green on `c961c66` (runs 47894163100, 47894163251); `evidence` under `web/st0-studio-cookies/c961c66/web/`.
**Not verified:** `ci` on this commit (next push).
**Decisions and questions:** None.
**Next:** `ci` green, then ask the founder to approve PR #14 (section 1.4).

#### 2026-12-07 18:52 UTC · web · web/st0-studio-cookies · PR #14
**Did:** Settled who makes Studio's cookie key: slice 8b's `ops` run generates `MONBRO_STUDIO_COOKIE_KEY` and sets it on `monbro-studio-dev` without printing it, as `docs/plans/stage-0.md` section 5 already has it for the API's session and TOTP keys, so the founder never types it. ADR-033, `docs/plans/stage-0-studio-cookies.md` and `docs/PROGRESS.md`'s web section say so; section 1.4's next step.
**Why:** The api lane proposed it through the coordinator. A key nobody sees can't leak from a phone's clipboard or a chat, and it follows the founder-approved Stage 0 plan; the 18:27 UTC entry's "the founder adds it" no longer holds.
**Verified:** None: documents only. `ci` on the previous commit (`9c41e2d`, run 47894841664) green.
**Not verified:** `ci` on this commit (next push); the `ops` step itself (slice 8b, api lane).
**Decisions and questions:** The key's generation, above: the web lane's call, which the coordinator asked for.
**Next:** `ci` green, then ask the founder to approve PR #14 (section 1.4).

---

## 4. Pull requests, gates and evidence

Each lane adds rows only to its own table, newest first. Before GitHub gives a PR its number, its row says `to open`.

### 4.1 Pull requests: the one session, then the api lane

| PR | Branch | What it changed | Review findings | Evidence |
|---|---|---|---|---|
| [PR #21](https://github.com/beurni2/Mon-bro/pull/21) | `api/st0-ops` | Slice 8b's second PR, CI configuration only: the `ops` workflow (`.github/workflows/ops.yml`: one job per script, by hand, from `main`, in the environment `dev`, each holding only its script's secrets) and `tools/ci/ops_steps.py` (flyctl 0.5.28 by its checksum, `monbro-dev`'s project pinned) with 39 tests; ADR-035 marked approved | Two fresh reviews of `2d9260f`, no high or medium. General: 3 low (a newer waiting run cancels the one before it, so "never cancelled" overstated; the T58 audit row's brackets; a padded project reference reported as another project). Privacy and security: 5 low (the admin URL in five jobs that read only its host; the same waiting-run point; flyctl's update check without `CI`; "runs from main" isn't "reviewed" on GitHub; `number` a free-text input). Fixed or answered in the commit after `2d9260f` (its log entry; the PR's Review section) | `ci` on the branch, linked in the PR |
| [PR #23](https://github.com/beurni2/Mon-bro/pull/23) | `api/st0-ops-probe` | Slice 8b's third PR: the probe takes PostgREST's 503 `PGRST002` (the Data API off) as a closed door at REST and GraphQL (`tools/ops/src/supabase-probe.ts` `noSchemaCache`), with tests; `ops`'s runs on `dev` recorded (`docs/plans/stage-0-ops.md` section 7); a `docs/LIMITATIONS.md` row | One fresh review of `db565f7` (privacy, security and general): no high; 2 medium (`PGRST002` also comes from an open PostgREST without a cache, so the doors stopped being an independent proof; the documents said `dev` answered `PGRST002`, which no log shows), 4 low (wrong test counts in the journal; the exception opt-out; two door cases missing and the founder to hear the relaxed check as a decision; a stale comment). All fixed or answered in `ac60f9d` (`docs/plans/stage-0-ops.md` section 8) | `ci` on the branch, linked in the PR; the `ops` runs' ids in the plan |
| [PR #20](https://github.com/beurni2/Mon-bro/pull/20) | `api/st0-ops-scripts` | Slice 8b's first PR: the API's link to Supabase's session pooler with TLS pinned to Supabase's root (`services/api/src/db/tls.ts`, `connection.ts`); `tools/ops`, the nine scripts the `ops` workflow will run against `dev`, with their tests against fakes of `flyctl` and Supabase and against Postgres; ADR-034 marked approved; ADR-035 (proposed) with `docs/TECH-DESIGN.md` section 11's Supabase and Fly rows | Two fresh reviews of `fc779a3`. General: no high; 2 medium (`apps list --json` may print `null`; REST and GraphQL passed on a 5xx), 4 low (the database not pinned to `dev`; `dev-clock` printing a driver's message; a test claiming more than it checked; no ADR for section 11). Privacy and security: no high; 2 medium (the database not pinned to `dev`'s project; the access token reads the JWT secret), 3 low (Storage's check blind to a public bucket; a database error beginning like the API's printed whole; the admin URL in every database script). All fixed or answered in the commit after `fc779a3` (plan section 6; the pin in PR 2) | `ci` run 47975543624 on `fc779a3`, and the last commit's run linked from the PR |
| [PR #19](https://github.com/beurni2/Mon-bro/pull/19) | `api/st0-adr-034` | ADR-034: slice 7's departures from `docs/TECH-DESIGN.md` section 10's `app` row (wider triggers; a stricter first job; the screenshots' APK build's second try from Google's copy of Central); the row rewritten; section 10's list of what `ci` runs names the API's image (PR #17) | A fresh review of `ba0fd7c`: no high; 3 medium ("opt-in" was a rule the code doesn't enforce yet; section 1.1 stale on this branch; the first job's stricter rule missing from the ADR), 5 low, 4 nits; all fixed or answered in the commit after it | `ci` on its last commit, linked from the PR |
| [PR #17](https://github.com/beurni2/Mon-bro/pull/17) | `api/st0-image` | Slice 8a: the API's image (`infra/api/Dockerfile`, its allowlist, a root `.dockerignore` of `*`), built and checked by `services/api`'s `build` script (`scripts/image.ts`) in `ci`'s `web` step; `src/main.ts` renamed `server.ts` (ADR-024); the plan's REST row answered | Two fresh reviews of `29edd0d`. General: no high; 2 medium (ADR-034 and `docs/TECH-DESIGN.md` in a rulebook PR of their own; the `web` step now needs Docker, undocumented), 4 low, 6 nits. Privacy and security: no high; 1 medium (a builder that reads only the root's `.dockerignore` would send the whole repository), 5 low, 4 nits. All fixed or answered in the commit after `29edd0d` (its log entry; `docs/plans/stage-0-image.md`, "Review") | `ci` run 47959665631 on `29edd0d`, and the last commit's run linked from the PR; the session's build, checks and run in the log entries |
| [PR #16](https://github.com/beurni2/Mon-bro/pull/16) | `api/st0-app-ci` | Slice 7: the `app` and `app-preview` workflows, `tools/ci/app_steps.py` and its tests, `web_evidence.py`'s push shared, EAS CLI's lockfile | A fresh review of `4d7ccdc`: no high finding; 2 medium (EAS CLI's tree resolved afresh in the step with `EXPO_TOKEN`; the gate failing open on a blobless fetch) and 12 low points and nits (the gate skipping once the app leaves `main`, tests that missed partial runs and links, buffered output lost at a timeout, the preview's Markdown from the token's job, the `preview` environment's reach, analytics, Maestro's regex ids, tracebacks, docs); all fixed or answered in the entry of the commit after it | `ci` run 47928511311 on `4d7ccdc`; `app` run 47923416978 and later on `api/st0-app-check`, the last 47951700708 at `4e51890` (`evidence:api/st0-app-check/4e51890/app/`), linked in the PR. Approved at `eb7df3a`, merged as `c99c498`; `ci` on `main` run 47956684336 |
| [PR #15](https://github.com/beurni2/Mon-bro/pull/15) | `api/st0-identity` | Slice 6: the phone sign-in (codes, limits, sessions, Studio's second factor, `GET`/`PATCH /v1/me`, the Studio overview), migration 0004, the staff-grant script, the privacy matrix with real sessions and the Studio roles | Two reviews of `e8d8eba`, general and privacy and security: 3 must-fix (a 500 when a window rolled over, installation ids in capitals, a code in the code request's own answer unscanned), and the should-fix findings and nits the 19:12 entry lists; all fixed or answered there. A fresh check of the fixes: 1 must-fix (a test that could flake on the fake clock) and 11 smaller points (the steps before a cell's request unscanned, `Retry-After` unchecked on a 429, the Studio role checked outside `decide`, among them); all fixed or answered in the entry after the merge of `main` | `ci` run 47892583422 on `e8d8eba`, and the last commit's run linked in the PR |
| PR #10 | `api/st0-schema` | Slice 5: the bootstrap, the migration runner and migrations 0001 to 0003 (the closed schema, geography and identity); the dev clock and the time module; the authorization module and the projections; the API with the health check; the privacy matrix and the leak scanner | Two reviews of `553cb2e`, general and privacy and security: 3 must-fix (the URL's `?host=`, a 500 on an unknown field, an unreadable path), 11 should-fix and 6 nits between them, all fixed; 6 points answered with a reason (unknown query keys, prod's marker, faults `monbro_app` can't plant, publications, body and code sentinels from slice 6); in the 16:53 entry and the PR's Review section; a fresh check of `f8a363e`: 2 should-fix (pino's fields could hide a value; invisible characters and bidi marks in names) and 6 nits, all fixed, in the 17:14 entry | `ci` run 47864869289 on `553cb2e`, and the last commit's run linked in the PR |
| PR #9 | `api/st0-signin-contract` | Studio's sign-in in the contract: the code checked before the number, against the installation that asked; no account or session for a non-staff Studio sign-in (FORBIDDEN); second-factor tokens bound to their installation and the role checked again; the enrolment fixture | Three reviews: privacy and security (4 should-fix, 2 nits), general (5 should-fix, 6 nits), then a review of those fixes (1 must-fix, 4 should-fix, 5 nits), then a last review (3 should-fix, 3 nits), then a review of the transitional installation fields (3 should-fix, 4 nits); all fixed or answered, in the 13:50, 13:59, 14:07 and 15:22 entries | `ci` runs 47832988800 and the last commit's, linked in the PR |
| PR #7 | `api/st0-format` | The French formatter for amounts and dates, `packages/domain/src/format/` (T4, T48), for the web lane; FQ29 | One review: 1 must-fix, 5 should-fix, 4 nits; all fixed or answered (Hermes not run), in the 12:57 entry | `ci` run 47822862579, and the last commit's run linked in the PR |
| PR #6 | `api/st0-contract` | Slice 4: `packages/contracts` (ADR-031), the v1 contract's 52 Stage 0 and Stage 1 operations as TypeBox data, `openapi.json`, the errors' messages, the specs' fixtures and the Prism mock | Three reviews: general (1 must-fix, 6 should-fix, 7 nits), privacy and security (1 must-fix, 10 should-fix, 5 nits), stock (2 must-fix, 5 should-fix, 8 nits); all fixed or answered, in the 04:25 entry | `ci` run 47745281234, and the last commit's run linked in the PR |
| PR #5 | `api/st0-fq27-names` | The copy lint capitalises "Plan d’achat", "Plan d’offre" and "Prix du Jour" (FQ27 answered, ADR-030); KD15 and eleven renders' statuses; handoff 0's brief asks for the capitals | No must-fix; 3 should-fix and 6 nits, all in the records, all fixed, in the 01:18 entry | `ci` run 47728235371, and the last commit's run linked in the PR |
| PR #4 | `api/st0-workspace` | The pnpm workspace (ADR-029), `packages/design-tokens`, the copy lint in `packages/domain` (ADR-028); Expo SDK 58 recorded; FQ27 | First review: 1 must-fix, 7 should-fix and 6 nits, all fixed or answered (the slice 9 lint, the long entry), in the 00:53 entry. Second review, of those fixes: 1 must-fix, 2 should-fix and 6 nits, all fixed or answered ("francs", other rewordings), in the 01:03 entry | `ci` runs 47723602249 and 47725360928, and the last commit's run linked in the PR |
| PR #3 | `api/st0-ci` | `ci`: `.github/workflows/ci.yml` and `tools/ci/ci_steps.py`, `ci_config_guard.py`, `toolchain.py` with their tests (from Tadayo's); the `evidence` branch | No must-fix; 5 should-fix and 7 nits, all fixed or answered, in the entry after the 00:02 one | `ci` run 47719794710, and the review commit's run linked in the PR |
| PR #2 | `api/st0-plan` | The Stage 0 plan (`docs/plans/stage-0.md`) with handoff 1's brief; FQ16 decided (ADR-027); two `docs/LIMITATIONS.md` rows | 8 should-fix and 5 nits: 12 fixed, 1 answered (timestamps), in the entry after the 23:50 one | None: no `ci` yet |
| PR #1 | `api/st0-unpack` | Unpacks the starter pack from `main`'s zip; records Stage 0's environment checks in `docs/LIMITATIONS.md` | 1 should-fix (nvm's place in the image), fixed; 3 nits, 2 fixed and 1 answered (the 21:40 entry) | None: no `ci` yet; checks in the 21:20 and 21:40 entries |

### 4.2 Pull requests: the app lane

| PR | Branch | What it changed | Review findings | Evidence |
|---|---|---|---|---|
| PR #18 | `app/st0-handoff-0` | Handoffs 0 and 1 into `design/reference/`: the deliveries, 84 frames, 22 component sheets, 77 inventory states marked received, the two checks (handoff 0's with D6 and the naming script) and handoff 1's brief, FQ30; section 0.8's two departures | One review of `fb7a07f` (1 must-fix, 7 should-fix, 9 nits), all fixed or answered, in the 2026-12-08 01:08 entry | `evidence` under `app/st0-handoff-0/cbfde9f/design/` (five contact sheets); `ci` run 47960004572 on `cbfde9f`, and the last commit's run linked in the PR |

### 4.3 Pull requests: the web lane

| PR | Branch | What it changed | Review findings | Evidence |
|---|---|---|---|---|
| PR #14 | `web/st0-studio-cookies` | Studio's sign-in steps and session sealed with AES-256-GCM under `MONBRO_STUDIO_COOKIE_KEY` (ADR-033), answering PR #8's privacy review; ADR-032 marked approved | One privacy and security review of `8ce99e0` (0 must-fix, 4 should-fix, 6 nits), all fixed or answered, in the 2026-12-07 18:44 entry | `evidence` under `web/st0-studio-cookies/8ce99e0/web/`; `evidence` under `web/st0-studio-cookies/c961c66/web/`; `ci` and `web` runs on `8ce99e0` (47890950087, 47890949848) and `c961c66` (47894163100, 47894163251), and the last commit's runs linked in the PR |
| PR #13 | `web/st0-tech-design-web` | `docs/TECH-DESIGN.md` section 10's `web` row aligned with PR #12's workflow, and ADR-032 recording its departures (a rulebook PR); section 1.1's web lines; `docs/PROGRESS.md`'s web section | One review of `defaf27` (0 blockers, 2 should-fix, 5 nits), all fixed or answered, in the 2026-12-07 18:04 entry | None: documents only; `ci` on the last push, linked in the PR |
| PR #12 | `web/st0-web-ci` | Slice 10: the `web` workflow (`.github/workflows/web.yml`) and `tools/ci/web_evidence.py` with its tests: the touched apps' smoke-test screenshots pushed to `evidence` | Two reviews: `e845d9e` (0 blockers, 4 should-fix, 6 nits), in the 2026-12-07 17:25 entry; `4059697` (0, 3, 6), in the 2026-12-07 17:42 entry; all fixed or answered | `evidence` under `web/st0-web-ci/e845d9e/web/`, `4059697/web/` and `0d51640/web/`; `ci` and `web` runs on `0d51640` (47882178939, 47882178919), `e845d9e` (47875054705, 47875054820) and `4059697` (47878607468, 47878607253), and the last commit's runs linked in the PR |
| PR #11 | `web/st0-studio-frames` | Studio from handoff 1's F46 and F47 (S01 / Connexion, S01 / Bureau, D5 settled), PR #9's contract (the installation on all four sign-in calls, FORBIDDEN), every way out revoking the session (`/deconnexion` for a refused overview), dates from `@monbro/domain/format`, `Referrer-Policy: same-origin` | Three reviews of `c5a32ff`: general (0 must-fix, 4 should-fix, 7 nits), privacy and security (0, 1, 2), screens (1, 6, 7); all fixed or answered, in the 16:25 entry | `evidence` under `web/st0-studio-frames/d6d9713/web/` (and `c5a32ff/web/` before the reviews); `ci` run 47866592929 on `74a6e34`, and the last commit's run linked in the PR |
| PR #8 | `web/st0-shells` | Slice 9 (web): `apps/site` (placeholder home, legal pages' places, FQ28), `apps/studio` (S01 / Connexion with the TOTP second factor, S01 / Bureau), the copy rule `monbro/no-inline-copy`, Next's and React's lint (ADR-029) | Three reviews of `a363ce8`: general (0 must-fix, 7 should-fix, 10 nits), privacy and security (0 must-fix, 2 should-fix, 4 nits), screens (3 must-fix, 6 should-fix, 5 nits); all fixed or answered, in the 13:45 entry | `evidence` under `web/st0-shells/a90d0db/web/`; `ci` run 47832640876 on `a90d0db`, and the last commit's run linked in the PR |

### 4.4 Gates

| Gate | Asked in | Report | The founder's answer | Recorded in |
|---|---|---|---|---|

### 4.5 Where the evidence lives

| Evidence | Where |
|---|---|
| Android screenshots, contact sheets and test logs of a pushed `app` run | The `evidence` branch, under `<branch>/<short-sha>/app/`; a run by hand, under `app-full/` |
| A branch's Expo Go link | The `app-preview` run's summary, and `<branch>/<short-sha>/app/expo-go.md` on `evidence` |
| Web screenshots | The `evidence` branch, under `<branch>/<short-sha>/web/` |
| App Store Connect uploads and Apple's processing state | The `app-release` run's log |
| Gate reports (PDF) | The `evidence` branch, under `gates/` |
| Spike reports | `docs/spikes/` on `main`, with their pictures and recordings on the `evidence` branch |
| Design handoffs: briefs, reviews and checks | `docs/design/handoff-<n>/`; a check's pictures on the `evidence` branch, under `<branch>/<short-sha>/design/handoff-<n>/check/` |
| Claude Design's deliveries | `design/reference/claude-design/handoff-<n>/`, as they arrived |
| CI runs | GitHub Actions; each entry names the run ids it relied on |
| The Supabase probe's results | The `ops` and `deploy-dev` runs' logs, quoted in the entry that relied on them |

---

## 5. How to audit this project

For an independent reviewer who has never seen Mon Bro:
1. **Read the orientation** (section 0) and `CLAUDE.md`. Note the ranking of the sources (ADR-017) and the departures (section 0.8).
2. **Pick the promises to check** from section 0.6, and find each one's rows in the audit map (section 2). Every row names where the rule is enforced and which test proves it.
3. **Open the code and the test** each row names, and run the test:
    - the backend: `pnpm test`, against Postgres;
    - the app: `pnpm --filter mobile test`;
    - the journal: `python3 tools/ci/journal_check.py --all`.

   A row whose test doesn't exist, doesn't run or doesn't test the rule is a finding.
4. **Try to break "private means private":** read the serializers and their whitelists, the leak scanner's sentinels and the privacy matrix's roles and states (`docs/TECH-DESIGN.md` section 9), and look for a field, route, notification, public page, share image, cache or log that the matrix doesn't cover.
5. **Try to break the money:** for each F test, check that only partner evidence (or the labelled simulated partner's) moves a participation to confirmed, that amounts are integers, that the close runs once and its price never changes, and that no refund can be instructed twice.
6. **Check the claims in the log:** pick entries, and check that what "Verified" says was run, against the CI runs and the evidence they cite (section 4.5). A "Verified" without a command is a finding.
7. **Check the screens:** compare the contact sheets on the evidence branch with their frames or renders, and with `design/reference/INVENTORY.md`'s statuses.
8. **Check the gates:** each gate's row in section 4.4, its report on the evidence branch, and the founder's answer in `docs/GATES.md`.
9. **Report** each finding with the file, the line and what goes wrong, citing the invariant, spec section or ADR.
