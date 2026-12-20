# Decisions

Record every technical choice the specs leave to you, and every ADR that proposes changing `docs/TECH-DESIGN.md`. An ADR changes the design only after the founder approves it. Decisions are numbered ADR-001 onwards.

Format:

```
## ADR-001 · <short title> · <date> · <status: decided | proposed | approved | rejected>
Context: what needed deciding and why.
Decision: what you chose.
Alternatives: what else you considered, and why not.
Consequences: what this commits us to; how to undo it.
Links: PR, spec sections, invariants.
```

ADR-001 to ADR-026 were written with the starter pack, on 2 December 2026, from the founder's answers that day (FQ1 to FQ6) and from what Tadayo and Yuvli, his earlier projects, learned (ADR-018).

## ADR-001 · The spec's stack: Expo React Native, Next.js, Fastify, PostgreSQL · 2026-12-02 · decided
Context: The build spec proposes one TypeScript codebase: React Native for Android and iOS, Next.js for Studio and the public web, a Node API and worker, and managed PostgreSQL, as replaceable choices the founder commits to (spec §25, §40). The first market is Android-first, on small phones and weak connections (spec §22, §33). The founder chose the spec's stack (FQ1).
Decision:
- One Expo app in TypeScript, with Expo Router, for buyers and Espace Pro, on Android and iOS. The SDK is pinned in Stage 0 to the one the stores' Expo Go runs (ADR-007), and upgraded in its own PR.
- Next.js for Founder Studio and the public pages, in two apps (ADR-025).
- Node 26, Fastify 5 and TypeScript for the API and the worker (ADR-005, ADR-024).
- PostgreSQL on Supabase (ADR-003, ADR-012).
- `packages/domain` holds the money arithmetic, the time windows and the French formatting, shared by every app, so they never drift.
Alternatives: Native Kotlin and Swift apps: the best feel, but two app codebases for a solo founder. Flutter: one app codebase, but in Dart, sharing nothing with the API and the web apps.
Consequences: Android builds and checks run on Linux runners; iOS needs macOS runners only for its builds and occasional screenshots. Expo's SDK cadence means a periodic upgrade PR.
Links: spec §25, §40; FQ1; `docs/TECH-DESIGN.md` section 1.

## ADR-002 · No outside code reviewer · 2026-12-02 · decided
Context: The founder's rule from his earlier projects: no CodeRabbit.
Decision: Every PR gets an independent review from a fresh Claude Code subagent. A change that touches authorization, identity, the database, time, idempotency, files, caches, tokens, notifications, public pages or share images also gets a privacy and security review. A change that touches money, stock, campaigns or the close gets a money and concurrency review (`docs/GITHUB.md`).
Alternatives: CodeRabbit's GitHub App, which the founder dropped.
Consequences: Review quality rests on the reviewer briefs in `docs/GITHUB.md`, the privacy matrix, the leak scanner and the money tests. Adding an outside reviewer later is a CI-configuration PR.
Links: T58; ADR-013.

## ADR-003 · Fly.io and Supabase, in Paris · 2026-12-02 · decided
Context: The founder chose Fly.io and Supabase (FQ2), as in his earlier projects. The users are in Burkina Faso. Supabase's regions page lists no African region (checked on 2 December 2026); Paris is among its European ones, and Fly has a Paris region too.
Decision:
- Supabase in Paris (`eu-west-3`) for Postgres and Storage, on the Pro plan.
- Fly.io in Paris (`cdg`): one app for the API and the worker, one for the site, one for Studio, per environment.
- The connection goes through Supabase's session pooler (`docs/LIMITATIONS.md`).
Alternatives: One cloud provider for everything, which means more to set up and run for a solo founder. Fly's Johannesburg region, which would put the API far from the database.
Consequences: Cross-border processing of Burkinabè personal data, which counsel reviews before production (FQ22). Stage 0 confirms Paris's latency from the session's and the founder's view; spike SP2 measures the app's.
Links: FQ2; spec §32, §33; `docs/TECH-DESIGN.md` section 8.

## ADR-004 · `dev` and `prod` only until the public launch · 2026-12-02 · decided
Context: The pilot has one operator. The spec separates development, partner sandbox and production credentials and data (spec §33).
Decision: `dev` serves every session and the founder's previews until Gate D. `prod` is created at Gate D for the pilot. The partner's sandbox, when there is one, connects only to `dev`. The restore drill runs on a temporary Supabase project. Staging comes before the public launch.
Alternatives: A staging environment from the start: a third set of secrets and bills, for no pilot benefit.
Consequences: `deploy-prod` is run by hand after a gate. The journal's section 0 lists staging as deferred.
Links: spec §33; `docs/TECH-DESIGN.md` section 8.

## ADR-005 · Plain SQL and generated contracts · 2026-12-02 · decided
Context: Stock, seats, the close and refunds depend on row locks in a fixed order, the clock read after them, and database constraints (T24, T54). The app and the web apps must not drift from the server.
Decision: The `postgres` driver with tagged-template SQL, and numbered SQL migrations. Fastify's TypeBox schemas generate `packages/contracts/openapi.json`, and the TypeScript types the app and web apps use are generated from it.
Alternatives: An ORM, which hides lock order and when the clock is read. Hand-written client types, which drift.
Consequences: SQL is reviewed as SQL. A contract change shows as a diff in `openapi.json`, in its own PR.
Links: spec §26 to §31; `docs/TECH-DESIGN.md` sections 6 and 7.

## ADR-006 · Design: the founder's brand, and Claude Design's frames · 2026-12-02 · decided
Context: The founder delivered a finished brand with his specs (FQ3), and his standing rule is that Claude Design designs and Claude Code never does (FQ6). The UI/UX spec's 28 renders were drawn with a fallback font, show a real brand's product photograph, and in places break the spec's own rules.
Decision:
- The brand guide V1 and its files are the brand, used as delivered.
- Claude Design draws the component sheet and the final frames the handoffs ask for, from the brand and the UI/UX spec. Handoff 0 is the component sheet and 23 key screens corrected (`docs/design/handoff-0/brief.md`).
- The renders are references for layout, hierarchy and copy, built in the brand's components, never shipped.
- Product photographs come only from shops; fixtures use the labelled missing-photo state (FQ19).
Alternatives: Building straight from the renders, which would ship their known differences and their fallback font.
Consequences: Each stage starts with a handoff from the app lane. The inventory tracks each state's render, frame and status.
Links: FQ3, FQ6, FQ19; T50; `docs/DESIGN-HANDOFF.md`.
Update 2026-12-10 (the rulebook PR, `claude/ai-catalog-r1-rulebook`): the line "Product photographs come only from shops" is amended by ADR-046 and T71: catalog photographs are Studio-approved with their rights; an offer's actual-item photos come from shops.

## ADR-007 · Expo Go for previews, then store builds from Stage 5 · 2026-12-02 · decided
Context: The founder wants to preview the app in Expo Go (FQ5). Expo Go has since SDK 53 had no push notifications, and it can't show the app's own icon and name or open the app from a link. Since 12 May 2026 it loads only projects its user or their organization owns. Expo recommends store testing tracks for testers. The founder has an Apple Developer account, but his uploaded builds don't appear in TestFlight (FQ26).
Decision:
- Until Stage 5, the app uses only what Expo Go contains (T61). CI publishes a branch as an EAS Update when asked (`app-preview`), and the founder opens it in Expo Go, signed in with the account that owns the project.
- From Stage 0, `app-release` uploads iOS builds to App Store Connect and reads back their processing state; it also attaches Android APKs. This proves signing and the store path early.
- In Stage 5, the app switches to store builds: preview builds that take EAS Updates on their own channel, and production builds that take none. Push, links, the app's icon and name come then.
- The SDK is the one the stores' Expo Go runs; when Expo Go moves to a new SDK, the app upgrades in its own PR.
Alternatives: Development builds from the start, which Expo recommends for real apps, but which need a working TestFlight or registered devices now.
Consequences: Push and links are tested only from Stage 5, and Gate C runs on store builds. Expo hosts the preview bundles, which hold code and synthetic fixtures only (T63). `EXPO_TOKEN` lives in the `preview` environment.
Links: FQ5, FQ26; T61; `docs/TECH-DESIGN.md` section 2.

## ADR-008 · Identity in the API: phone codes through an SMS adapter · 2026-12-02 · decided
Context: Buyers and merchants sign in with a phone number and a one-time code, with limited attempts and resends, recovery that revokes old sessions, extra proof for historic payments and payout identity, and a second factor for Studio staff (spec §2, §32). The SMS provider isn't chosen, and must deliver to Burkina Faso's numbers (FQ11).
Decision: The API is its own identity provider.
- It sends codes through an `sms` adapter, stores them hashed, and enforces spec §32's limits with answers that never say whether an account exists.
- Verification issues a short-lived access token and a refresh token, stored only as a hash, rotated on use, and bound to the app installation.
- Studio staff add a TOTP second factor.
- `dev` has listed test numbers whose codes come from a secret; a `prod` configuration refuses them.
- Supabase Auth isn't used, so no app holds a Supabase credential (T15).
Alternatives: Supabase Auth's phone sign-in, which would tie the provider to its list or a hook, and split identity across two systems beside the branch grants and Studio roles.
Consequences: More identity code in Stage 0, covered by the privacy matrix. The provider's key lives only in Fly secrets.
Links: spec §2, §18, §32; T21; FQ11.

## ADR-009 · A simulated partner until one is contracted · 2026-12-02 · decided
Context: No payment partner or network is selected (spec §15, §40; FQ21). The spec allows ordinary shopping and synthetic financial fixtures to be tested internally meanwhile, labelled as such (spec §34).
Decision:
- The partner adapter implements spec §15's operations. Its first implementation, `simulated`, exists in `dev` and in tests only, with scripted outcomes that cover F01 to F16. `ops` scripts and fixtures choose the outcome.
- Its authorization page and every record it produces are labelled "Simulation — aucun argent réel".
- Paid joins are a switch that stays off everywhere but `dev` until the contracted partner's evidence is recorded (T44).
Alternatives: Waiting for a partner before building money, which would stall Stages 4 and 6.
Consequences: Gates B and C show synthetic money, labelled. The real adapter is its own work in Stage 8 or later, and is certified against the same tests.
Links: spec §15, §34, §39, §40; T44; FQ21.

## ADR-010 · Private files through short-lived URLs, public photos as derivatives · 2026-12-02 · decided
Context: Spec §26 asks for private attachments behind short-lived authorized URLs, and spec §25 for a CDN for public derivatives. Request photos can reveal what a buyer typed; verification documents and evidence are restricted (spec §4, §32).
Decision:
- Private buckets for request attachments, verification documents and case evidence. The API issues a short-lived read URL per request, after its authorization check, for that actor and object.
- One public bucket for merchandising derivatives (product and branch photos), made by the worker after it checks and strips each upload.
- The app and the web apps write only to the signed upload URL the API issued for their own pending upload.
Alternatives: Serving every file through the API, which costs bandwidth on weak connections for public photos.
Consequences: A private URL is short-lived. Private objects are uploaded with `Cache-Control: no-store`, and Stage 1 checks on `dev` that a private URL stops working at its expiry; if Supabase's CDN keeps serving it, private files go through the API instead (`docs/LIMITATIONS.md`). The leak scanner treats any storage URL outside its audience as a leak.
Links: spec §4, §25, §26, §32; T14, T15.

## ADR-011 · A clock that only `dev` can move · 2026-12-02 · decided
Context: Gates need quotes to expire, requests to lapse and campaigns to close on demand, not after a day or a week.
Decision: The server's clock is `clock_timestamp()` plus an offset, read after the locks. The offset comes from a `dev_clock` table that exists only in `dev`. In `prod` the offset is a constant zero, with no table or setting that can change it, and a test proves that a `prod` configuration refuses any offset. The app follows `server_time`, so its countdowns move with it.
Alternatives: Waiting for real times, which is too slow. Per-request time headers, which could leak into `prod`.
Consequences: Demonstrations are scripts in `tools/ops/`. A test holds a command on its lock across a boundary, and proves that the decision uses the time after the lock.
Links: T1, T5, T54.
Update 2026-12-09 (api lane, `api/st1-totp-wall-clock`): ADR-039 (proposed) leaves the offset out of one reading, real time, for the Studio authenticator's codes only.

## ADR-012 · Supabase's own data API stays closed · 2026-12-02 · decided
Context: Supabase exposes tables in its `public` schema through its REST and GraphQL endpoints, and grants its public roles access by default. Anyone holding a project's public key could then read marketplace data, bypassing the API.
Decision:
- The data API (REST and GraphQL) is turned off in both projects.
- The tables live in a schema the data API doesn't expose (`app`).
- `anon`, `authenticated` and `service_role` get no grants on it. `service_role` bypasses row-level security by Supabase's design, so for it the missing grants are the lock.
- Row-level security is on for every table, with no policies, as a closed backstop.
- The API and the worker connect as `monbro_app`, which owns the `app` schema and its tables. A bootstrap script creates the role and the schema once per database, as `postgres`. Every migration runs as `monbro_app`. No role Mon Bro creates gets `BYPASSRLS`.
- `ci` does the same (ADR-020).
- Storage's private buckets get no policies; the public bucket holds only derivatives.
- The Supabase probe checks each real project with the public key, and fails on anything but a refusal or an empty answer.
Alternatives: Row-level security policies as the authorization layer, which would duplicate the authorization module.
Consequences: The founder turns the data API off in each project's settings. The probe runs after every deploy; its results on `dev` and `prod` are part of Gates 0 and D.
Links: T15; `docs/TECH-DESIGN.md` sections 1 and 9.

## ADR-013 · The founder approves each PR, and Claude Code merges it · 2026-12-02 · decided
Context: Every PR is opened from the founder's GitHub account, so GitHub can't take his approving review. In his earlier projects he approves each PR in its thread and has Claude Code merge it.
Decision: Once `docs/GITHUB.md`'s steps 1 to 6 are done, the founder approves the PR in a message in the thread that reported it. Claude Code then squash-merges it through REST at the head he approved, with a merge message that holds no personal data. Nothing on GitHub approves a PR. A push after the approval needs a new approval. Only the founder passes a gate.
Alternatives: The founder merges every PR himself, from his phone.
Consequences: If GitHub refuses the session's merge of a workflow PR, the founder merges that one with Squash and merge at the approved head. A destructive migration merges only after the founder's own yes in the thread that does it (`CLAUDE.md`, "Git").
Links: ADR-002, ADR-014; `docs/GITHUB.md`.

## ADR-014 · Three lanes and a coordinator, from inside Stage 0 · 2026-12-02 · decided
Context: The founder chose three lanes (FQ4). Much of Stage 0 is a chain, and several of its PRs add workflow files, each needing no other branch meant to merge.
Decision:
- The api thread builds Stage 0's slices 1 to 4 alone. The web thread starts once the contract and its mock are on `main`; the app thread once the `app` workflow has run green.
- The three threads keep the rules in `docs/MILESTONES.md`, "Lanes": each session checks itself; a freeze before every workflow PR; one merge at a time, tested with the others' work; numbers that never collide; one thread at a time on `dev`; the shared `evidence` branch; the journal's parts; the joint gates.
- The app lane owns the design process for all three lanes: the handoffs, the inventory and `design/reference/`.
- The founder approves a PR in the thread that reported it. A message from another Claude, the coordinator's included, isn't an approval, however it's worded.
- The founder's yes for anything on `CLAUDE.md`'s "Ask me first" list counts only in the thread that will do it.
Alternatives: Two lanes with the web apps in the api lane, which would make the api lane the bottleneck for both money and Studio. One thread, the slowest.
Consequences: Up to three PRs can wait for the founder at once. A PR that merges `main` after another thread's merge needs a new approval.
Links: FQ4; ADR-013; `docs/MILESTONES.md`; `docs/GITHUB.md`.

## ADR-015 · Plans and design records live in the repository · 2026-12-02 · decided
Context: The journal must let an agent who knows nothing about Mon Bro start work or audit the project from the repository alone.
Decision: Stage and slice plans go in `docs/plans/`. Each design handoff's brief, its reviews and the check of what came back go in `docs/design/handoff-<n>/`. Exports stay in `design/reference/claude-design/handoff-<n>/`. A check's pictures are evidence, on the `evidence` branch. Every document cites repository paths only.
Alternatives: A shared folder outside the repository, which a reader of the repository can't open.
Consequences: A plan or check the coordinator passes on goes into the repository, in the PR of the lane that builds on it, before that lane builds on it.
Links: `CLAUDE.md`, "The journal"; ADR-021.

## ADR-016 · `dev` holds synthetic data and the founder's test accounts · 2026-12-02 · decided
Context: The spec separates development data from production (spec §33), and its acceptance tests use synthetic identities and fixtures (spec §36; ux §28). Gates need the founder's own phone signed in to `dev`.
Decision:
- `dev` holds synthetic data, seeded by scripts from the specs' fixtures.
- The founder's test accounts are the only real ones. They add only test content.
- Their phone numbers, and everything they add, are personal data: never in logs, PRs, the journal or evidence. Scripts and seeds never read or change those accounts.
- No real shopper's, merchant's or payment's data ever goes into `dev`.
Alternatives: Seeding the founder's account into scripted data, which would skip the very flows the gates check.
Consequences: Gates go through the app itself. Fixtures use the missing-photo state (FQ19) and live only in builds that point at `dev` or the mock.
Links: spec §33, §36; T60; FQ19.

## ADR-017 · How the sources rank · 2026-12-02 · decided
Context: The build spec says to use it for product behaviour and the UI/UX spec for screens, French copy and accessibility (spec §41). The UI/UX spec says the build spec governs behaviour (ux, "Handoff conventions"). Their renders sometimes disagree with their own text.
Decision:
1. A later explicit decision of the founder's wins.
2. The build spec governs behaviour.
3. The UI/UX spec governs screens, copy and accessibility, where it agrees with the build spec.
4. The brand guide and its files govern the brand.
5. A spec's text beats its renders: a render is an illustration.
6. Where the sources are silent, the default in `docs/QUESTIONS.md` stands.
Alternatives: None that keeps one answer per question.
Consequences: The known differences between renders and rules are listed in `design/reference/INVENTORY.md`, and handoff 0 corrects the key ones.
Links: spec §41; `docs/INVARIANTS.md`.
Update 2026-12-10 (the rulebook PR, `claude/ai-catalog-r1-rulebook`): amended by ADR-043, which ranks the founder's two December 10 specifications.

## ADR-018 · Tadayo as a read-only reference · 2026-12-02 · decided
Context: Tadayo (`beurni2/tadayo`, public) is the founder's earlier project, built by Claude Code since 1 November 2026. Its `tools/ci/`, its workflows and its `docs/LIMITATIONS.md` solved the journal tools, the evidence pushes, the Supabase bootstrap and probe, Fly's limits and dozens of session limits. Yuvli, the founder's other project, adapted them (its pack's rows are in `docs/LIMITATIONS.md` here).
Decision: Claude Code reads Tadayo's repository for tooling and lessons. It adapts what it takes, and cites the file and commit in its PR. It never takes a product rule from Tadayo, never writes to that repository, and never shares data between the projects.
Alternatives: Solving each tooling problem again.
Consequences: The journal tools in `tools/ci/` start as Yuvli's adaptation of Tadayo's, changed for three lanes and Mon Bro's keys. The first rows of `docs/LIMITATIONS.md` come from those projects, to confirm here.
Links: `CLAUDE.md`, "How you work"; `docs/LIMITATIONS.md`.

## ADR-019 · Nine stages, mapped to the spec's milestones · 2026-12-02 · decided
Context: The spec plans milestones 0 to 6, with exit demonstrations (spec §34). The screen ids already use B and M, so stage names like "B1" or "M1" would be confused with screens.
Decision: Stages 0 to 8, with branches named `<lane>/st<stage>-<slice>`, grouped into Gates 0 and A to E as `docs/MILESTONES.md` maps them to the spec's milestones. Spikes are SP1 onwards.
Alternatives: The spec's seven milestones as the stages, which would put money, campaigns and buying plans in one stage.
Consequences: Each gate's evidence includes the spec's exit demonstration for its milestone.
Links: spec §34; `docs/MILESTONES.md`.
Update 2026-12-10 (the rulebook PR, `claude/ai-catalog-r1-rulebook`): amended by ADR-050, which adds Stage 2A after Gate A.

## ADR-020 · CI runs the bootstrap as a role made like Supabase's `postgres` · 2026-12-02 · decided
Context: On Supabase, the role `postgres` that runs the bootstrap isn't a superuser. Tadayo found that a statement only a superuser may run passes a plain CI Postgres and fails on `dev`.
Decision:
- `ci`'s Postgres service's superuser is `supabase_admin`.
- `db-bootstrap` makes, as `supabase_admin` in one transaction: Supabase's `anon`, `authenticated` and `service_role`; and the role `postgres` as Supabase's image has it (`NOSUPERUSER CREATEDB CREATEROLE LOGIN REPLICATION BYPASSRLS`, the owner of the database `postgres`).
- It checks that `postgres` isn't a superuser, then runs `db/bootstrap.sql` connected as `postgres`, as `ops` does on `dev`.
- Migrations and tests run as `monbro_app`.
Alternatives: A plain superuser in CI, with the first failure found on `dev`.
Consequences: `db/bootstrap.sql` is written for a role that isn't a superuser. The first `ops` bootstrap on `dev` is still the proof. Tadayo's ADR-026 and its `tools/ci/ci_steps.py` are the model.
Links: ADR-012; T15, T58; `docs/TECH-DESIGN.md` section 10.

## ADR-021 · The inventory is kept current, and `design/reference/` changes only in set ways · 2026-12-02 · decided
Context: `design/reference/` holds what came from outside (the renders, the founder's brand, Claude Design's deliveries), which nobody edits, beside files Claude Code must keep current.
Decision: Nothing in `design/reference/` is edited, moved or renamed, with these exceptions:
- `INVENTORY.md` is kept current, and no row is ever deleted; a state that goes away is marked.
- An export the founder uploaded into `claude-design/` moves into its `handoff-<n>/` folder.
- A later checked handoff's frame of a state replaces that state's file in `screens/`, and a later component sheet replaces the one in `components/`. The older file stays as it arrived in its handoff's folder, and the inventory says where each file now comes from.
- `brand/` changes only when the founder delivers a brand revision himself. The old files stay in `docs/reference/`.
- Each delivery enters through the app lane once it's checked, in a design PR of its own.
Alternatives: No edits at all, which stops the inventory from tracking the work.
Consequences: `CLAUDE.md`'s layout lines, `design/reference/README.md` and `docs/DESIGN-HANDOFF.md` say the same.
Links: `docs/DESIGN-HANDOFF.md`; `design/reference/INVENTORY.md`; ADR-006, ADR-015.

## ADR-022 · First-party analytics, logs and crash counts · 2026-12-02 · decided
Context: Spec §39 defines the measurement events from server transitions, with pseudonymous actors. Third-party SDKs that see personal data need the founder's approval (T63).
Decision: Events are written by the API from authoritative transitions (spec §39's list), with event id, version, zone, category and a pseudonymous actor or cohort. The app sends only crash counts and screen timings to the API, with no personal data. No third-party analytics or crash SDK (FQ13).
Alternatives: A hosted analytics SDK, which would see device and behaviour data.
Consequences: Dashboards are Studio's (S13) and the pilot report's. The log test checks that no restricted value appears.
Links: spec §35, §39; T13, T63; FQ13.

## ADR-023 · Postgres search for the pilot · 2026-12-02 · decided
Context: Spec §25 proposes PostgreSQL search with normalized French text, synonyms and catalog attributes for the pilot, benchmarked before adding a separate system.
Decision: Full-text search with `unaccent`, a French configuration and a synonyms table over the catalog and requests, behind the authorization module. Measure it in the `load` workflow before Gate D.
Alternatives: A hosted search service, which would see the catalog and queries, and add a dependency.
Consequences: Search results recheck every predicate at the action (spec §5), because an index lags.
Links: spec §5, §25; T28.
Update 2026-12-10 (the rulebook PR, `claude/ai-catalog-r1-rulebook`): amended by ADR-048: pgvector after exact, alias and full-text retrieval, for the catalog only.

## ADR-024 · The worker as a process group of the API's image · 2026-12-02 · decided
Context: Spec §25 asks for one deployable API and a separately scalable worker, with the same transaction boundary for money, allocation and order state.
Decision: One package, `services/api`, with two entry points, `server.ts` and `worker.ts`, deployed as one image on Fly with two process groups, `app` and `worker`, scaled apart.
Alternatives: Separate packages for the API and the worker, which would duplicate the authorization, time and command modules.
Consequences: A migration and both processes ship together. The worker's lag and dead letters show in the incident dashboard (spec §33).
Links: spec §25, §31; T55.

## ADR-025 · Studio and the public site as two Next.js apps · 2026-12-02 · decided
Context: Spec §25 puts Studio and the public web on Next.js. Studio is a privileged console with staff sessions and a second factor; the public pages are anonymous and shared widely.
Decision: Two apps: `apps/site` for the public pages, the legal pages and the app-linking files, and `apps/studio` for Founder Studio, each on its own host with its own content security policy. Neither holds a server secret: both call the API, Studio with the staff session.
Alternatives: One Next.js app with two route groups, which would put Studio's code and cookies beside the public pages.
Consequences: Two Fly apps per environment. The web lane owns both.
Links: spec §19, §21, §25; T16.

## ADR-026 · Screens seen through Android's emulator and Maestro · 2026-12-02 · decided
Context: Cloud sessions have no emulator or simulator. The founder previews in Expo Go, which can't produce evidence for every state.
Decision: The `app` workflow builds the app as a standalone APK on a Linux runner, runs it in Android's hardware-accelerated emulator, and drives the Lab with Maestro to screenshot every touched state at 390 points, 320 points and 200% text. `app-ios` does the same on an iPhone simulator when a slice needs it. Jest covers logic and components in the session.
Alternatives: Rendering the app on the web for screenshots, which differs from Android's text and layout.
Consequences: Android, the primary platform, is what the snapshots show. Maestro is a CI tool that sees only fixtures.
Links: `docs/TECH-DESIGN.md` sections 2 and 9; T51.

## ADR-027 · `com.monbro.app` as the bundle id and the Android package · 2026-12-06 · decided
Context: The iOS bundle id and the Android package can't change once the App Store record exists or the app is published. The founder's guide of 5 December 2026 proposed `com.monbro.app` for both (FQ16), and he had to answer before registering it.
Decision: `com.monbro.app` for the iOS bundle id and the Android package, decided by the founder on 6 December 2026 in the api thread.
Alternatives: The reverse form of a domain the founder might register (FQ15); none exists yet.
Consequences: The founder registers `com.monbro.app` and creates the app record "Mon Bro" in App Store Connect before `app-release`'s first upload (Stage 0, slice 10). The Expo config carries it from Stage 0: `app-release`'s iOS archive and Android APK (slice 10) and Stage 5's store builds use it; Expo Go ignores it. Changing it after the App Store record exists means a new app record.
Links: FQ16, FQ15; ADR-007; `docs/plans/stage-0.md`.

## ADR-028 · String files: where system copy lives, its audiences and its status keys · 2026-12-07 · decided
Context: The copy lint runs "over every string file" (T47; `docs/MILESTONES.md`, Stage 0), and must know whose copy a string is (tu for buyers, vous for shops and Studio) and which status it belongs to ("Tu participes !" only for a confirmed place). The sources don't say what a string file is. The app (Expo) and the web apps (Next.js) can all import JSON.
Decision:
- Every piece of system copy the app, Founder Studio, the public pages, pushes and share cards show lives in a JSON file in a `strings/` folder, named for its audience: `buyer.json` (the buyer app and the public pages), `pro.json` (Espace Pro), `studio.json` (Founder Studio) or `shared.json` (copy more than one audience shows, in neither tu nor vous). A large file may be split as `<audience>.<part>.json`.
- A string file is an object of plain-identifier keys whose leaves are templates with `{name}` placeholders; amounts and dates are placeholders filled by `packages/domain`'s formatters (T48). Nested keys read as dotted paths.
- A status's words go only under keys whose path holds its segments: `participation.confirmed` ("Tu participes !", "Ton acompte est confirmé", "Ta place a été confirmée"), `refund.confirmed` ("Remboursé", "remboursés", "Remboursement confirmé", "Remboursement effectué") and `price.final` ("Prix final"). A condition ("Si tu participes, …", after "si", "quand" or "lorsque") isn't the status.
- `pnpm lint:copy` (`packages/domain/src/copy/`) reads every file git tracks or would track in a `strings/` folder, skipping `design/reference/` and `node_modules`. It fails on any file there, at any depth, that isn't `strings/<audience>.json` or `strings/<audience>.<part>.json`, on a file it can't read, and on each rule's finding, so no copy sits in a `strings/` folder unread. The folder's name is read in any case (`Strings/` too).
- A link with its scheme (`https://`, `whatsapp://`, `monbro://`, `mailto:`, `tel:`) isn't copy, so the rules set it aside. A bare domain ("monbro.bf/plans") is read as copy: strings write links with their scheme.
- The product names are checked in their exact forms. Plan d’achat, Plan d’offre and Prix du Jour are always capitalised (FQ27, answered by the founder; ADR-030); "bons plans" takes its capital at the start of a string, a line or a sentence.
- When the app and the web apps arrive (slice 9), their lint forbids copy written straight into components, so no copy escapes the string files.
Alternatives: TypeScript string modules (typed keys, but the copy lint would have to parse TypeScript); one file per app with the audience in each key (easy to get wrong silently); an i18n library's catalog format (a dependency for a French-only pilot).
Consequences: The app and web lanes put their copy in these files from their first screen. Adding an audience, a status key or another string-file kind is a change to the copy lint and this ADR, in its own commit with tests.
Links: T34, T37, T41, T47, T48, T62; FQ27, ADR-030; `docs/plans/stage-0-workspace.md`; ux §23. The command line's file listing and skipped folders are adapted from Tadayo's `packages/domain/src/copy/cli.ts` (`beurni2/tadayo` at `9e4fda0`, ADR-018).

## ADR-029 · The workspace's tools · 2026-12-07 · decided
Context: Stage 0 asks for TypeScript strict, lint and format across a pnpm workspace (`docs/TECH-DESIGN.md` section 3; `docs/MILESTONES.md`, Stage 0), without naming the tools.
Decision:
- pnpm 12.26.0 (`packageManager`, its tarballs pinned in `pnpm-lock.yaml`), Node 26 (`.nvmrc`, `engines`).
- TypeScript 6.0 with `tsconfig.base.json`'s strict settings, as Tadayo's (`beurni2/tadayo` at `9e4fda0`, ADR-018). TypeScript 7 is out, but typescript-eslint 8.74 accepts only TypeScript below 6.1, so 6.0 stays until it does.
- ESLint 10 with typescript-eslint's `strictTypeChecked`, and Prettier 3 (`printWidth` 120), over the TypeScript workspace; documents, design references, CI configuration and generated files keep their own form. `eslint.config.js` is Tadayo's, unchanged but for its first comment, and `.prettierignore` is adapted from Tadayo's (both at `9e4fda0`).
- Vitest for tests. Scripts and command lines run as TypeScript through Node's own type stripping (`node file.ts`), with no build step.
- `packages/design-tokens` writes `generated/tokens.ts` and `generated/tokens.css` from the founder's JSON with `tokens:generate`, commits them, and its test fails when they differ from the JSON or from what the generator writes now. The CSS variables keep the names of the founder's `mon_bro.css`.
- The app and the web apps add their frameworks' own lint settings to the root config when they arrive.
Alternatives: Biome for lint and format in one tool (Expo and Next.js document ESLint); generating the tokens at build time (the app and the web apps would each need the generator).
Consequences: Upgrading a tool is a dependency change in its own commit. TypeScript moves to 7 when typescript-eslint supports it.
Links: `docs/plans/stage-0-workspace.md`; ADR-001, ADR-018.

## ADR-030 · The product names always capitalised (FQ27) · 2026-12-07 · decided
Context: T47 lists the product names capitalised ("Plan d'achat", "Plan d'offre", "Le Prix du Jour") and also asks for the specs' exact strings, which write three of them in lower case mid-sentence: in the UI/UX spec, "Créer un plan d’offre" and "Confirmer mes prix du jour" (M04), "Créer un plan d’achat" and "Publier le plan d’achat" (B15, B32), "Les plans d’offre" and "Les plans d’achat" (B15), "Une boutique a proposé un plan d’offre" (ux §15), and eleven of its renders (KD15); in the build spec, "Créer un plan d’achat" (spec §3) and "Créer un plan d’offre" and "Confirmer mes prix du jour" (spec §18); in the invariants, T53's "Les plans d'offre, Les plans d'achat". FQ27 asked the founder which to follow; its default followed the UI/UX spec.
Decision: The founder answered on 7 December 2026, in the api thread: always capitalise. "Plan d’achat", "Plan d’offre" and "Prix du Jour" are capitalised wherever they stand in a sentence, plural included ("Les Plans d’offre"), overriding the lower-case forms in the UI/UX spec, the build spec and T53 (CLAUDE.md: his later explicit decision beats the sources; ADR-017). The copy lint (`packages/domain/src/copy/rules.ts`) accepts only those forms. "bons plans" takes its capital at the start of a string, a line or a sentence ("Bons plans"); mid-sentence both "bons plans" ("Les bons plans") and the tab's name "Bons plans" pass. The other names keep their one form.
Alternatives: The UI/UX spec's lower case mid-sentence (FQ27's default, now replaced).
Consequences: The strings for B04, B15, B17, B21, B32, B34, M04, M23 and the notifications write the names capitalised, where the specs' text and renders show them in lower case; `design/reference/INVENTORY.md` (KD15) and the journal's §0.8 list the departure, and handoff 0's brief asks Claude Design for the capitals. Going back would loosen the copy lint, in its own commit with tests.
Links: FQ27; T47, T53; ADR-017, ADR-028; spec §3, §18; ux §15, §16; B04, B15, B17, B21, B32, B34, M04, M23; KD15; `docs/plans/stage-0-fq27-names.md`.

## ADR-031 · Contract operations as TypeBox data in `packages/contracts` · 2026-12-07 · decided
Context: ADR-005 has Fastify's TypeBox schemas generate `packages/contracts/openapi.json`, and `docs/MILESTONES.md` wants the contract and its mock in slice 4, before the API exists (slice 5), so the web lane can start against it. Nothing says how the operations are declared, or how the document is built without a running server.
Decision:
- Each operation is declared as data in `packages/contracts/src/operations/`: its id, method, path, summary, description and sources, whether it's public, idempotent (an `Idempotency-Key`) or versioned (`If-Match`), its query, body and success schema, and the errors it adds to those every operation of its kind returns (`src/operation.ts`, `standardErrors`).
- The schemas are TypeBox 1.x (`typebox` 1.4.8, the line `@fastify/type-provider-typebox` 6.3.0 names as its peer). Named schemas (`src/registry.ts`) become `components.schemas` and are referred to everywhere else; tagged unions become `oneOf` with a discriminator; request bodies refuse unknown fields and answers stay open.
- `src/document.ts` builds the OpenAPI 3.1 document, with the specs' fixtures (`src/fixtures/`) as named examples and one example per error code. `pnpm --filter @monbro/contracts openapi:write` writes `openapi.json`; `openapi:check` (`ci`'s `openapi` step) and the tests fail when it and the schemas differ.
- The errors' safe French messages live in `packages/contracts/strings/shared.errors.json`, read by the copy lint (ADR-028).
- The Prism mock (`@stoplight/prism-cli` 5.16.0, `pnpm --filter @monbro/contracts mock`) serves `openapi.json` on port 4010; `src/mock.test.ts` starts it and checks its answers.
- From slice 5, the API's Fastify routes register these declarations with the same schemas, and a test fails when a route and the contract disagree.
Alternatives: Generating the document from a running Fastify server with `@fastify/swagger` (it needs the API first, so the web lane would wait for slice 5 or later); writing `openapi.json` by hand (it drifts from the server, which ADR-005 rules out); zod, as Tadayo does (Fastify's documented type provider for ADR-005 is TypeBox).
Consequences: A contract change is a change to these files and a diff in `openapi.json`, in the api lane's own PR (`docs/MILESTONES.md`, "Lanes"). The mock checks a request's shape, not what only the API can (authorization, time, idempotency, stock). Prism's development dependencies carry advisories that the `audit` step, which reads production dependencies only, doesn't count; it runs only on a developer's machine and in tests.
Links: ADR-005, ADR-008, ADR-010, ADR-018, ADR-028; spec §28; `docs/TECH-DESIGN.md` sections 6 and 7; `docs/plans/stage-0-contract.md`. The structure is adapted from Tadayo's `packages/contracts` (`beurni2/tadayo` at `9e4fda0`, ADR-018).

## ADR-032 · The `web` workflow shoots whole apps at four widths, from wider triggers · 2026-12-07 · approved
Context: `docs/TECH-DESIGN.md` section 10's `web` row asked for "Playwright screenshots of the touched pages at 390 and 1280 points" on pushes that change `apps/site/**`, `apps/studio/**` or `packages/**`. Slice 10 (PR #12, merged as `b223a6e`) built the workflow with three departures, each a superset of the row, named in its journal entries and PR body but without an ADR.
Decision:
- **Whole apps, not pages.** The workflow runs the smoke tests of each web app the branch touched since it left `main` (on `main`, the push), and both apps by hand, for a shared path, or when it can't tell (`tools/ci/web_evidence.py`, `touched_apps`, `diff_base`). A state's screen draws on components, strings and layouts shared across pages, so a page-level choice would need a map from files to pages that drifts; an app's whole run costs under two minutes.
- **Four widths.** Each state at 390, 320 and 1280 points and at 390 with 200% text, unless its test names fewer, because `CLAUDE.md` asks every state to be snapshotted at 320 points and 200% text as well; one contact sheet per app and width.
- **Wider triggers.** Also the workspace's root files (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.nvmrc`), the workflow's own file and the scripts it runs, since each changes what is built or shot: a lockfile-only Next.js bump re-shoots.
- The row in `docs/TECH-DESIGN.md` section 10 is rewritten to say so.
Alternatives: Pages chosen from the changed files (a map to keep, and states missed when a shared component changes); 390 and 1280 only (less than `CLAUDE.md` asks); the row's three paths (a dependency bump would publish nothing).
Consequences: About 10 MiB on `evidence` per run that touches both apps, kept bounded by the monthly reset with the founder's yes (`docs/TECH-DESIGN.md` section 3). To undo: narrow `paths` and `SHARED` together (`web_evidence_test.py`'s `Workflow` test holds them equal) and `WIDTHS`, in a CI-configuration PR (T58).
Links: PR #12; `docs/TECH-DESIGN.md` sections 3 and 10; `.github/workflows/web.yml`; `tools/ci/web_evidence.py`; T58. Approved by the founder with PR #13 (merged as `b4f9e74`) on 2026-12-07.

## ADR-033 · Studio seals its sign-in and session cookies with a server-side key · 2026-12-07 · decided
Context: Studio's server keeps the sign-in steps and the session in HttpOnly, Secure, SameSite=Strict `__Host-` cookies (`apps/studio/src/session.ts`). The SMS step held the staff member's whole number and the session the API's access and refresh tokens, in clear: anyone reading the browser's cookie store, a copy of a request or a proxy's log read them, and the raw tokens worked against the API directly, past Studio. PR #8's privacy review found it, and the answer was to seal them before Studio goes on `dev` (slices 8b and 8c).
Decision:
- `apps/studio/src/seal.ts` seals `__Host-mb_signin`, `__Host-mb_second_factor` and `__Host-mb_session` with AES-256-GCM (Web Crypto, no dependency), a fresh 12-byte nonce per value and `v1|<cookie name>` as additional data: `v1.<nonce>.<ciphertext and tag>` in strict, unpadded base64url, at most 3,800 characters. A value it can't open (another key, another cookie's, another version, changed, cut, padded, in clear) is no step and no session, and `proxy.ts` expires a session cookie it can't open. The installation id, an opaque random UUID, stays in clear.
- The key is `MONBRO_STUDIO_COOKIE_KEY`, 32 random bytes in base64 or base64url, a Fly secret on `monbro-studio-dev` (later `monbro-studio`). Like the API's session and TOTP keys (`docs/plans/stage-0.md` section 5), it is generated inside slice 8b's `ops` run and set there without being printed, so nobody types or sees it. A public development key stands in only when Studio shows the contract's fixtures (`src/config.ts` `showsFixtures`: mock mode against a local API, or no API address outside production); against any real API the key is required whatever `NODE_ENV` says, and the development key is refused as a configured key. `instrumentation.ts` checks the key and `MONBRO_API_URL` as the server starts; the build needs neither, and the key is read at run time, never built in.
- Changing the key (running that `ops` step again) ends every Studio session and sign-in step: that is the rotation.
Alternatives: Keeping the state server-side behind an opaque id (a store Studio doesn't have, for three short-lived values); signing without encrypting (the number and the tokens would stay readable); a library such as iron-session (a dependency for forty lines of Web Crypto).
Consequences:
- A server without the key, or with a malformed one, logs why and answers every path, `/robots.txt` included, with a 500 (Next keeps the process up after a failed `register`), so a Fly health check on any path fails the deploy. A sealed session is about a third longer than the clear one, far under 4 KB.
- Sealing gives confidentiality, not protection from theft: a stolen sealed cookie still works through Studio until it expires (12 hours at most, ADR-008), as a session cookie would. Its defences stay HttpOnly, Secure, SameSite=Strict, the `__Host-` prefix, the refresh bound to the installation id, and sign-out revoking at the API.
- Rotating the key after it leaks stops new forgeries and readings, but the tokens already read from sealed cookies stay valid at the API until they expire: revoke the Studio sessions at the API too. The contract has no operation for that yet (sign-out revokes one session, with its own token), so until one exists the remedy is the 12-hour wait.
- `docs/TECH-DESIGN.md` section 11 lists the services and where their keys live; this key belongs to no outside service and lives in Fly secrets like the others, so the section doesn't change.
- To undo: write the cookies in clear again in `src/cookies.ts` and `proxy.ts`, and remove `instrumentation.ts`.
Links: PR #8's privacy review (`docs/JOURNAL.md`, the 2026-12-07 13:45 UTC entry); `docs/plans/stage-0-studio-cookies.md`; ADR-008; T13.

## ADR-034 · The `app` workflow's wider triggers, its stricter first job, and its build's second try from a copy of Maven Central · 2026-12-08 · approved
Context: `docs/TECH-DESIGN.md` section 10's `app` row runs it on "pushes that change `apps/mobile/**`, `packages/**` or `design/reference/**`, and by hand", and its first job skips the rest "while `main` has no app". Slice 7 (PR #16, merged as `c99c498`) built the workflow with three departures, each named in its journal entries and PR body. Guard 1 kept the row's rewrite out of that CI-configuration PR, so the ADR goes with the row in a docs PR of its own, as ADR-032 went with PR #13 for `web`.
Decision:
- **Wider triggers.** Also the workspace's root files (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.nvmrc`), the workflow's own file and the scripts it runs (`tools/ci/app_steps.py`, `gradle-mirror.init.gradle`, `web_evidence.py`, `ci_steps.py`, `toolchain.py`), since each changes what is built or shot. `app_steps_test.py` holds `TRIGGERS` and the workflow's `paths` equal.
- **A stricter first job.** It skips the rest while neither `main` nor the branch has ever had the app, and fails once either has and the app isn't there: a branch behind a `main` that has it, a branch that deletes it, or `main` after a merge that did (`tools/ci/app_steps.py` `gate`, `app_history`; T58). The row said only "while `main` has no app".
- **A second try from a copy of Central.** The first try reads Maven Central itself. A build that failed to download something is tried once more, after 30 seconds and only if more than 15 minutes of its 40 are left (`RETRY_WAIT`, `RETRY_ROOM`), with `tools/ci/gradle-mirror.init.gradle`, which points every repository on Central, in every build, at Google's copy on Cloud Storage, and puts it first among the plugin repositories. Maven Central answers 429 to the shared addresses of GitHub's runners (runs 47919056266, 47941210265's attempt 1, 47946438185; `docs/LIMITATIONS.md`), and the same runner asking again is refused again. Google's copy calls itself "not an officially supported Google product", so it serves only the second try, and only for the APK the emulator's screenshots use, built in a job with no secret and a read-only token that isn't kept.
- The row in `docs/TECH-DESIGN.md` section 10 is rewritten to say so.
Alternatives: The row's three paths (a dependency bump or a change to the workflow's own scripts would shoot nothing); the row's first job (a branch that drops the app, or is behind a `main` that has it, would pass with nothing shot); retrying Central (the block outlasts a job); Google's copy for every build (the first try would never read Central itself); caching Gradle's downloads between runs (a cold cache still meets the block, and a cache is one more thing a branch could plant).
Consequences:
- A root-file change on any branch that has the app runs the emulator job, about 15 minutes. A build that met Central's block takes one more configuration phase and 30 seconds.
- The copy may serve only that second try of the screenshots' APK. Today only `app.yml`'s `shots` job runs `app_steps.py build`, and its APK never leaves the job (`publish` takes only checked PNG and JPEG images). `gradle`'s retry is on by default, though, so this is a rule, not yet a check: `app-release`, and any build that is signed, uploaded or installed on a phone, must not call `build` or `gradle` with the retry, and reads Central itself. Before `app-release` exists (Stage 0 slice 10, the app lane's `app/st0-release`), the retry becomes an explicit option, off by default and passed only by `app.yml`, with a test in `app_steps_test.py` that holds it there: in the api lane's slice 10b if it comes first, else in slice 10's own CI-configuration PR. Giving the copy to any other build needs a new ADR.
- What's left of the risk: Gradle's dependency verification is off, so a tampered plugin or library from the copy would go unnoticed. It would run code while the APK builds, and inside the APK on the emulator, in a job with no secret and a read-only token that isn't kept; at worst it could make the screenshots on `evidence` lie to a reviewer, never reach a phone or a store. No Gradle cache is kept between runs; if one is added, no signed or uploaded build ever restores a cache that an `app` run wrote, `main`'s included.
- To undo: narrow `paths` and `TRIGGERS` together; restore the first job's rule; drop the init script and the retry's `--init-script` in `tools/ci/app_steps.py` `gradle`; each in a CI-configuration PR (T58).
Links: PR #16; PR #17's review (`docs/plans/stage-0-image.md`, "Review", on `api/st0-image`); `docs/plans/stage-0.md` slice 7; ADR-026, ADR-032; T58. Approved by the founder with PR #19 (merged as `05a0585`) on 2026-12-08.
Update 2026-12-08 (app lane, `app/st0-release`): the rule is now a check. `gradle`'s retry from the copy is an option, off by default (`retry_mirror`, and `build --retry-mirror`, which must be spelled whole); `app.yml`'s `shots` job passes it and nothing else does, and `app_steps_test.py` (`test_only_the_shots_build_asks_for_the_mirror`) fails if any workflow's other job, or any other script, asks for it. `app-release` builds its APK with one attempt from Central itself (ADR-036).

## ADR-035 · `dev`'s database secrets as the admin URL and the app's password, and a passing Fly organization token · 2026-12-08 · approved
Context: `docs/TECH-DESIGN.md` section 11 keeps "the session pooler's database URLs in the GitHub environments" and "a deploy token per app in each GitHub environment". Slice 8b's `ops` scripts (PR #20, `api/st0-ops-scripts`; `docs/plans/stage-0-ops.md`) store them otherwise, and PR #20's review asked for the departure to be an ADR. The founder already added the secrets named below (2026-12-08 02:56 UTC), from `docs/plans/stage-0-ops.md` section 4.
Decision:
- **The database.** The `dev` environment holds `DEV_DATABASE_ADMIN_URL`, the session pooler's URL as `postgres` copied from Supabase, and `DEV_DATABASE_APP_PASSWORD`, `monbro_app`'s password (20 to 128 letters, digits and hyphens), not a second URL. `ops` builds `monbro_app`'s URL from the admin URL's host, the project reference and that password (`tools/ops/src/environment.ts` `appDatabaseUrl`), gives the password to `monbro_app` as a SCRAM verifier (`ops bootstrap`), and stages the URL on `monbro-api-dev` as `DATABASE_URL`, unprinted. Nobody types or escapes a URL with a password in it, and the API's URL exists only in Fly's secrets.
- **Fly.** Besides a deploy token per app (`FLY_API_TOKEN_API`, `_SITE`, `_STUDIO`), `dev` holds `FLY_API_TOKEN_ORG`, an organization token, only until `ops fly-apps` has made the three apps: a deploy token is made for an app that exists, and a token can't make another. The founder then deletes it in Fly and in GitHub. `tools/ops/src/fly.ts` lets it list the organizations and apps and make one of the three apps, nothing else.
- `SUPABASE_PUBLISHABLE_KEY` (public by design) is kept with the secrets so the probe reads it as it reads the rest; `SUPABASE_SERVICE_KEY` waits for Storage, in Fly secrets only, as section 11 says.
- Section 11's Supabase and Fly rows are rewritten to say so.
Alternatives: The app's URL typed as a second secret (a password with a reserved character must be percent-encoded by hand, and the two URLs can drift apart); the apps made by hand in Fly's dashboard (three more founder steps, and their names typed rather than held in code); an organization token kept for every deploy (it can act on every app of the organization, where a deploy token acts on one).
Consequences:
- Changing `monbro_app`'s password is `DEV_DATABASE_APP_PASSWORD` changed, then `ops bootstrap` run again, which sets it and stages the new URL. The admin URL is read by every database script for the pooler's host; only `bootstrap` connects with it.
- The organization token is a step that must be finished: until it is deleted, `dev` holds a token that can make apps. `docs/plans/stage-0-ops.md` section 4 step 8 says so.
- `prod` follows the same pattern when it is made, under its own environment.
- To undo: store `DEV_DATABASE_URL` as a secret, read it in `ops` instead of building it, and drop `appDatabaseUrl`; make the apps by hand and drop `fly-apps` and `FLY_API_TOKEN_ORG`.
Links: PR #20; `docs/plans/stage-0-ops.md` sections 2 and 4; `docs/plans/stage-0.md` section 5, items 4 and 5; ADR-012, ADR-020; T13, T15, T57. Approved by the founder with PR #20 (merged as `a0f3bc7`) on 2026-12-08.
Update 2026-12-09 (api lane, `api/st1-storage`): its line on `SUPABASE_SERVICE_KEY` is replaced by ADR-038 (approved with PR #56): a Supabase secret key, `SUPABASE_SECRET_KEY`, in the environment `dev`, given to the `ops` scripts `storage` and `supabase-probe`, and staged on Fly by `storage`.

## ADR-036 · `app-release` in Stage 0: no App Bundle yet, a debug-signed APK, and uploads of `prod` from `main` alone · 2026-12-08 · approved
Context: `docs/TECH-DESIGN.md` section 2's `app-release` row asks for "a signed App Bundle and a universal APK" on Android, and an iOS archive uploaded to App Store Connect with the API key, with Apple's processing state read back (FQ26); section 10 runs it "by hand, on a chosen branch". Stage 0 slice 10 builds it (`.github/workflows/app-release.yml`, `tools/ci/app_release_steps.py`, `docs/plans/stage-0-app-release.md`). Guard 1 keeps the rows' rewrite out of this CI-configuration PR, so it follows in a docs PR of the app lane.
Decision:
- **No App Bundle until Google Play's upload key.** An App Bundle is only for Google Play, and it is signed with the upload key Google Play enrols, which needs the Play Console account (FQ24, Stage 5). Until then the Android job builds one universal APK, for all four ABIs, signed with the debug key that `expo prebuild`'s template gives release builds, and attaches it to the run for 14 days: a build to install by hand, never for a store. `CLAUDE.md` says the same ("Android test builds are APKs attached to the workflow run").
- **Only `prod` is uploaded.** `environment: prod` builds without the Lab and checks for it; `environment: dev` builds a release that keeps the Lab, checked to hold it, and is never uploaded. `plan` refuses an upload of `dev` before anything builds.
- **Uploads from `main` alone, on GitHub's own runners.** A dry run (`upload: false`) builds and checks any branch and touches nothing at Apple. An upload runs only in a run of `main`: the sign job's `if` asks for it, and `app_release_steps.py` refuses any other `GITHUB_REF`, and any runner that isn't GitHub-hosted (`RUNNER_ENVIRONMENT`), before it reads the key. The `release` environment that holds the key should itself be limited to `main`, with the founder as its required reviewer and no bypass for administrators: a setting only the founder can make (sessions can't read environments).
- **The key never shares a machine with the build.** `ios-build` runs the workspace's tools with no secret and signs ad hoc; `ios-sign`, on a fresh runner and checkout, takes the archive as one tar it checks member by member, checks it again, and signs it with Xcode's automatic signing and the API key, for the team that App Store Connect's record of `com.monbro.app` names (no variable holds the team).
- **Build numbers** are `<run number>.<run attempt>`, so no two runs or attempts upload the same number.
Alternatives: An App Bundle signed with a key made now (Google Play would enrol its own upload key in Stage 5 anyway, and a key kept for nothing is one more secret); the APK signed with a release key of our own (the same, for a file installed by hand); uploads from any branch (any branch's code would run beside the key, and Apple would hold builds no one reviewed); one job that builds and signs (the pods' scripts and Metro would run on the machine that holds the key).
Consequences:
- The first upload creates Apple's cloud-managed distribution certificate and an Xcode-managed profile for `com.monbro.app`: certificates are the founder's to approve (`CLAUDE.md`, "Git"), so the first run with `upload: true` waits for the founder's yes in the app thread. The key is an Admin key; whether Xcode's cloud signing works with a narrower role is unverified, and is tried after that first upload.
- In Stage 5, the Android job adds the App Bundle, signed with the upload key from GitHub's `release` environment, and Google Play's internal testing (FQ24); a new ADR then replaces this one's first point.
- To undo the `main`-only rule: drop the `github.ref` conditions in `app-release.yml` and `MAIN` in `app_release_steps.py`, in a CI-configuration PR (T58).
Links: `docs/TECH-DESIGN.md` sections 2, 10 and 11; `docs/plans/stage-0-app-release.md`; FQ24, FQ26; ADR-007, ADR-027, ADR-034; T58, T61. Approved by the founder with PR #27 (merged as `5d95c4e`) on 2026-12-08; `docs/TECH-DESIGN.md` sections 2 and 10's rows rewritten with the app lane's `app/st0-release-record` PR. The founder limited the environment `release` to `main`, with the founder as its required reviewer, the same day, and the first upload ran from `main` after the founder's yes (run 48096526730: Apple's state VALID).

Update 2026-12-08 (app lane, `app/st0-sp1`): FQ31 answered by the founder's approval of PR #30 (`5f6c737`): `apps/mobile/app.json` declares `ios.config.usesNonExemptEncryption: false`, so the iPhone builds `app-release` uploads from now on declare that they use only exempt encryption (`expo config --type introspect` shows the key; the next upload confirms it; `docs/QUESTIONS.md`, FQ31).

## ADR-037 · The journal, the progress page and the inventory's counts split so no two lanes edit one file · 2026-12-09 · approved
Context: three lanes merge into `main` one at a time (ADR-014), and every PR so far (#8 to #48) has edited `docs/JOURNAL.md`; most also `docs/PROGRESS.md`, and the app and web lanes `design/reference/INVENTORY.md`. Each merge left the other lanes' open PRs in conflict, so each needed `main` merged in, a rebuilt journal, a new `ci` run and a new card from the founder. Rebuilding web PR #46 on app PR #45 (`4347bf7` with `ffa959e`) showed where: the inventory's hand-kept "Counts" paragraph, which both lanes rewrite, and the journal's audit-map rows T1, T53 and T54, single table rows that hold several lanes' text. Code never collided: `docs/MILESTONES.md`'s lane ownership of folders works. The founder asked for a structure under which the lanes don't conflict (9 December 2026, in the project's restructure thread).
Decision:
- **The journal becomes a hub and one file per lane.** `docs/JOURNAL.md` keeps how to read it, the rules, section 0 and section 5, and everything written up to the split, frozen: the old state blocks, audit map, log and PR tables. Each lane then writes only `docs/journal/<lane>.md` (`shared`, `api`, `app`, `web`): its state (`## 1. State`, first line `**Updated:**`), its audit rows (`## 2. Audit map`: the rows for what it built since the split, by the same keys) and its PR table (`## 4. Pull requests`). `shared.md` is the old shared block 1.1 with the gates and evidence tables, kept by the api lane (ADR-014), and the home of cross-lane work.
- **One log entry, one file.** Each commit adds `docs/journal/log/<lane>/YYYY-MM-DD-HHMM-<branch>.md` holding its one entry, in the same heading and six fields. A file never changes once written; a mistake is corrected by a new entry. Two branches, even of one lane, never add the same file.
- **The checks follow.** `tools/ci/journal_check.py --branch` checks the same six rules over the hub and these files once `docs/journal/` exists, and the old ones before; `--all` checks every file. The hook counts any file under `docs/journal/` as the journal. Guard 1 counts the journal's Markdown files under `docs/journal/` among the logs a CI-configuration PR may change. `tools/ci/journal_port.py` moves a pre-split branch's entries out of the hub, unchanged, during its merge of `main`.
- **The progress page splits the same way:** `docs/PROGRESS.md` becomes an index; each lane keeps `docs/progress/<lane>.md`, the api lane `shared.md`. A request to another lane goes in the asking lane's own file, under "Needs from the other lanes", naming the lane asked.
- **No hand-kept totals in shared files.** The inventory's counts paragraph goes; `python3 tools/ci/inventory_counts.py` prints the families and states by lane and status from the rows. The app lane's design line quotes it.
- **Append-only logs merge by union.** `.gitattributes` gives `docs/DECISIONS.md`, `docs/QUESTIONS.md` and `docs/LIMITATIONS.md` git's built-in `merge=union`, so two lanes' new ADRs, FQs or limits at the end of a file merge cleanly in the lanes' own `git merge origin/main`. GitHub's own conflict check ignores the attribute, so the PR may still show a conflict until the lane merges `main` in, as now.
- **The lockfile:** on a `pnpm-lock.yaml` conflict, take `main`'s and run `pnpm install`, never a hand merge.
- `CLAUDE.md` ("The journal", "Between sessions"), `docs/MILESTONES.md` ("Lanes"), `docs/GITHUB.md` and `docs/TECH-DESIGN.md` section 3 say so, in the second of two PRs: guard 1 keeps the checks' PR (this ADR, `tools/ci/`) apart from the move itself.
Alternatives: keeping one journal with stricter section discipline (it already had one block, log section and PR table per lane, and still conflicted: shared rows and totals); `merge=union` on the whole journal (a row two lanes changed would be kept twice, silently); one file per audit key (130 files, and two lanes still meet in a key); generating the hub's views in CI and committing them (a generated file both lanes regenerate conflicts the same way).
Consequences:
- A lane's PR edits no lines another lane edits in normal work. The exceptions: the three logs (appends merge by union; in-place edits only to a lane's own items), the inventory when the app lane's design PR records a handoff in web families, the lockfile, and the rulebook and `docs/plans/stage-<n>.md`'s index, which change in their own PRs. Two open PRs of the same lane always meet in that lane's state file; the second to merge rewrites its state.
- Union merges can keep both sides of one line silently; the lanes read the three logs' diff after merging `main`. Follow-ups, in a CI-configuration PR of their own: a duplicate-number check for ADRs, FQs and limitations, and `.gitattributes` among guard 1's files (T58).
- To read the newest log entries: `ls docs/journal/log/<lane>/ | sort` (the names sort by time), or `cat` them; older entries stay in the hub's section 3. An audit key's whole picture is the hub's frozen row with each lane's row since: `grep -h '^| T9 ' docs/JOURNAL.md docs/journal/*.md`.
- Branches open at the split port their journal once with `journal_port.py`, and move their state, PR row and progress lines into their lane's files by hand.
- To undo: fold the lane files back into the hub in a docs PR, then drop the split mode from `journal_check.py`, the hook and guard 1 in a CI-configuration PR (T58).
Links: `docs/MILESTONES.md` "Lanes"; ADR-014, ADR-021; T58. PRs: the checks' PR, then the move's PR.
Update 2026-12-09 (cross-lane, `claude/project-thread-35s7ze`): approved by the founder with PR #49, merged as `ef82f6f` at 20:34 UTC (the checks); the move follows in its own PR, under the coordinator's freeze.
Update 2026-12-10 (api lane, `api/st1-ci-docs`): the two follow-ups are done with PR #82 (`dbe3516`): guard 3, `tools/ci/log_numbers.py` (an ADR heading, an FQ entry, a field line or a limitation's Limit cell kept twice fails `ci`), and any `.gitattributes` among guard 1's files. Reading the three logs' diff after merging `main` stays.

## ADR-038 · `dev`'s Supabase secret key for Storage in the GitHub environment `dev`, given to the bucket script and the probe, and staged on Fly for the API · 2026-12-09 · approved
Context: Stage 1's slice 5 brings uploads (`docs/plans/stage-1-api.md` section 6): the API signs an upload URL for one pending object and short-lived read URLs (ADR-010), and the worker reads each upload, strips it and writes its derivatives (T14, ADR-024). Storage's buckets and objects have row-level security and no policy (T15, checked by the probe), so each of these needs a key that acts past row-level security. `docs/TECH-DESIGN.md` section 11 keeps "the service key only in Fly secrets", and ADR-035 says the key waits for Storage there. Two things off Fly need it too:
- the `ops` script that makes the two buckets (ADR-010: one private, one public for derivatives only; slice 5b), never by hand;
- the probe's Storage checks (`tools/ops/src/supabase-probe.ts`, its header): a test object put in the private bucket and read back with the key, the control that shows the publishable key's refusal would have seen something; that refusal, with and without a URL; no bucket public but the derivatives', with the private bucket's limits as made; ADR-010's check that a signed read URL stops working at its expiry despite Supabase's CDN; and the probe user its header names (a Supabase Auth user, made and removed through Auth's admin API, to show that a signed-in `authenticated` token sees nothing either), unless slice 5 finds a narrower proof (`docs/plans/stage-1-api.md` section 6).
Supabase now has secret keys (`sb_secret_…`) beside the legacy `service_role` key, which it deprecates in early 2027. A project can hold several secret keys, each named, and each can be deleted on its own, which can't be undone; Supabase recommends one per backend component. It refuses a secret key in a request whose User-Agent looks like a browser's, a safeguard rather than a guarantee. Either kind acts as Postgres's `service_role`, past every row-level policy (Supabase, "Understanding API keys" and "Rotate a leaked or compromised API key", read on 2026-12-09).
Decision:
- **A secret key, not the legacy one.** The founder makes one secret key in `monbro-dev` (Settings, API Keys), named "Mon Bro dev", and adds it to the GitHub environment `dev`, which is limited to `main`, as `SUPABASE_SECRET_KEY`. Nobody pastes it in a chat or types it into Fly.
- **Two `ops` scripts get it, by name, and nothing else.** Each job of `ops.yml` and `deploy-dev.yml` gives its step only the variables its script's `Script` lists in `tools/ci/ops_steps.py`, which checks they are there; `ops_steps_test.py` (`test_each_script_has_its_own_job_in_dev_with_its_own_secrets_and_nothing_else`) and `deploy_dev_steps_test.py` hold the workflows to those lists (slice 5b, a CI-configuration PR under a freeze, T58):
    - `storage`, a new script run by hand from `main`'s head: makes the two buckets through Storage's API when they are missing, checks their settings, and stages the key on `monbro-api-dev` as the Fly secret `SUPABASE_SECRET_KEY`, unprinted, as `test-codes` stages `DEV_TEST_CODES` (staged, it reaches the Machines at the app's next deploy);
    - `supabase-probe`, by hand and after every deploy in `deploy-dev.yml`.
    Not `migrate`, `seed`, the deploys, `bootstrap`, `ci`, `app`, `web` or the previews.
- **On Fly,** the API's and the worker's Machines (the two process groups of `monbro-api-dev`, ADR-024) read it from `SUPABASE_SECRET_KEY`. The app and the web apps never hold it: they put their own pending upload at the signed URL the API issued (T15, ADR-010).
- **It never shows.** `tools/ops`'s redactor holds it on every line it prints (`hold`, which already matches `sb_secret_`), no check's name or note carries it (T57), and GitHub masks it in logs. The API and the worker log a Storage failure by its kind only, never a Storage client's message, an object's path or a signed URL (T57). From slice 5, the leak scanner counts a Supabase key in any answer as a leak, as it counts a storage URL outside its audience.
- `docs/TECH-DESIGN.md` section 11's Supabase row says so. On approval, this replaces ADR-035's line on the service key.
- `prod`'s key is decided again when `prod` is made, under its own environment.
Alternatives:
- **Section 11 as written: the key in Fly secrets only.** The founder would type it into Fly, and whatever else needs Storage would run inside the API's Machine: the bucket script and the probe's object checks as commands in the API's image (which allows only its own commands, `services/api/scripts/image.ts`), reached with `fly machine exec` through the deploy token. That puts probe code into the image that serves people and a remote exec into each deploy, and makes each rotation a founder step in Fly. It is the other reading the founder can choose.
- **Two keys, one for the API and one for the probe,** as Supabase recommends (one per component). The probe's key could then be deleted without touching the API, and replacing it would need no deploy; and the job most exposed, `deploy-dev`'s probe, which runs on every push to `main` after a full install in a public repository, would never hold the key the API uses. Against it: a second key and secret for the founder now, and both keys act alike on Storage, so either one leaked needs the same rotation of what it reached. ADR-038 keeps one for `dev`, whose data is synthetic; `prod` should have one per component.
- **No key off Fly: the buckets made by SQL** (an insert into `storage.buckets` through the admin URL that `bootstrap` already uses, which Supabase's guide allows) **and a probe without objects.** The probe could read the buckets' rows but would never ask Storage's door about an object that exists, so its refusal would prove nothing, and ADR-010's expiry check would become a one-off by hand.
- **The legacy `service_role` key.** Supabase deprecates it in early 2027, before the pilot, and it can't be revoked on its own as a secret key can.
Consequences:
- What the key can do on `dev`: read, write and delete every object in Storage; make, delete and change buckets (make the private one public, lift its size or type limits), which the probe's check of the buckets would show at its next run; sign a read URL for any object, with an expiry its holder picks, which deleting the key very likely doesn't revoke, since Storage checks its own signature (Supabase's pages don't say; slice 5 checks it); and call Supabase Auth's admin API, which Mon Bro uses at most for the probe's own user. The same environment already holds the database's admin URL, which reaches more (every table). `dev` holds synthetic data only (T60), and the identity documents tried there are blank test pictures (`docs/plans/stage-1-api.md` section 10, item 4). Both scripts run only from `main`: the environment's branch limit, and `ops_steps.py`'s check of `GITHUB_REF`. On Fly the key sits beside `DATABASE_URL` in the API's Machines, so any job holding `FLY_API_TOKEN_API` (`bootstrap`, `keys`, `test-codes`, `deploy-api`) could read it there, as it could that URL.
- Rotation: make a new secret key, replace `SUPABASE_SECRET_KEY` in GitHub, run `ops storage` (it stages the new key), then `ops deploy-api` (or let the next `deploy-dev` deploy it), check through the API on `dev` that an upload URL is signed and that the probe passes, and only then delete the old key in Supabase, which can't be undone. After a leak, consider the project's JWT signing key too, for read URLs already signed.
- The first run of `ops storage` on `dev` is the check that Storage takes a secret key as `supabase-js` sends it: it makes the buckets through Storage's API with that key. So the `storage` script and its job (slices 5s and 5b in `docs/plans/stage-1-api.md` section 2) come before slice 5's routes, which need the buckets anyway. If Storage refuses the key, the legacy key stands in, in the same places, until it doesn't, with a row in `docs/LIMITATIONS.md`.
- To undo: set a key on Fly by hand and deploy the API (the first alternative), take the variable out of `storage` and `supabase-probe` (a CI-configuration PR) and the object checks out of the probe, then delete the old key in Supabase and the secret in GitHub.
Links: PR #56; spec §25 and §26; `docs/plans/stage-1-api.md` sections 2, 6 and 10 and risk R3; `docs/TECH-DESIGN.md` section 11; ADR-010, ADR-024, ADR-035; T14, T15, T57, T58, T60.
Update 2026-12-09 (api lane, `api/st1-storage`): approved by the founder with PR #56 (decision card at `4eeef02`, 22:15 UTC), merged as `7d08964`. The founder added `SUPABASE_SECRET_KEY` to the environment `dev` at 22:26 UTC (sessions can't read it: `ops storage`'s first run is the check). Slice 5s builds the `storage` script and the probe's Storage checks (`docs/plans/stage-1-storage.md`).

## ADR-039 · The Studio authenticator's codes are checked against real time, without `dev`'s offset · 2026-12-09 · approved
Context: Studio staff sign in with a TOTP second factor (ADR-008, T21). An authenticator app counts 30-second steps from real time (RFC 6238); the API accepts the step before, the step and the step after (`services/api/src/auth/totp.ts`, `acceptedStep`). The API compared the code with the server's time, which on `dev` is `clock_timestamp()` plus the offset in `app.dev_clock` (ADR-011, T5). SP3 moved `dev`'s offset 696 seconds ahead on 8 December (`docs/spikes/SP3.md`), 23 steps, after the founder's enrolment, and the offset only grows. On 9 December every right code the founder typed was refused, and the fifth refusal locked the account ("Compte bloqué après trop d'essais"). Any later offset would do the same on `dev`, and re-enrolling would not help: the first code of an enrolment is checked the same way.
Decision:
- **An exception to T5's first bullet and to ADR-011's decision,** which put `dev`'s offset on every reading of the time module, for this one check. T1 still holds as written: the code is checked against the database's clock, read through the time module after the command's locks; only the offset is left out.
- The time module gets a second reading, `Clock.wall(tx)`: Postgres's `clock_timestamp()` without `dev`'s offset, read in the command's transaction under READ COMMITTED like `sample` (`services/api/src/time/clock.ts`). On `prod` it is the same query as `sample`.
- It answers its own type, `WallNow`, whose field is `wallMicroseconds`, so it passes neither for the API's `ServerNow` nor for `@monbro/domain`'s `ServerTime`. `eslint.config.js` refuses a call to `wall` anywhere in `services/api/src` but `auth/second-factor.ts`, the time module and the tests. Only `verifySecondFactor` (`services/api/src/auth/second-factor.ts`) reads it, for the code's step. The second-factor token's expiry, the enrolment window and every instant written stay the server's time (T1).
- The tests' fake clock models the offset (`shift`, forward only, and `peekWall`, `services/api/src/time/testing.ts`), and the identity kit's `totp` makes codes from real time, as an app shows them.
- `docs/TECH-DESIGN.md` section 6 names the exception beside "plus the `dev` offset"; T5 in `docs/INVARIANTS.md` points to this ADR, and so does an "Update" line under ADR-011.
Alternatives:
- **Re-enrol the founder after each move of the clock.** The enrolment's first code is checked against the moved time too, so it fails the same way.
- **Widen the accepted window on `dev`.** It would have to grow with every move, and would accept old codes.
- **The founder sets the phone's clock ahead by the offset.** It works until the next move, and moves every other app's time on the phone.
- **The Node process's clock instead of the database's.** T1 keeps one clock, the database's, read through the time module; a second source could drift from it.
Consequences:
- On `dev`, a code is accepted by real time while the session's `server_time` and expiries follow the moved clock, so a gate can still move time and staff can still sign in. On `prod` nothing changes.
- `last_used_step` is now a real-time step. Codes accepted before this change were all accepted at offset 0 (the founder's enrolment, before SP3), so no stored step is ahead of real time.
- The founder's locked account is unlocked once by `ops staff --command unlock` after this is deployed.
- To undo: revert the PR. On `dev`, codes are refused again: some once the offset passes 30 seconds, every one once it passes about a minute (the window takes one step on each side).
Links: spec §32; `docs/TECH-DESIGN.md` section 6; `docs/INVARIANTS.md` T1, T5, T21; ADR-008, ADR-011; `docs/spikes/SP3.md`.
Update 2026-12-09 (api lane, `api/st1-storage`): approved by the founder with PR #59 (decision card at `bddc285`, 23:30 UTC), merged as `eb20ef3`; `deploy-dev` deployed it (run 48431283383), and `ops staff --command unlock --number 1` (run 48433359602, from `main`'s head after its `ci`) cleared the founder's code limits and second-factor lock on `dev`. ADR-011's Update line, written before the answer, says "proposed"; this line supersedes it.

## ADR-040 · T24's lock order gains the catalog's variant, between campaign and branch stock · 2026-12-10 · approved
Context: T24 says competing writes take their locks in one order: campaign, branch stock and pool, participation, finance rows. Stage 1's slice 6b (`api/st1-stock`, `docs/plans/stage-1-stock.md`) brings Studio's merge of a duplicate variant (spec §19, §26), which moves the duplicate's units into the target's line at every branch at once, through the ledger (T22). Locking the duplicate's lines isn't enough: a branch's movement could make a new line of the duplicate after the merge has read its lines, and its units would stay on a merged variant, counted nowhere a shop can sell them. Something above the lines must serialise a merge against every movement of its variants, and T24's list doesn't name the catalog.
Decision:
- **The variant's row lock joins T24's order, after campaign and before branch stock and pool:** campaign, catalog variant, branch stock and pool, participation, finance rows. Nothing before it changes.
- A branch's movement takes its variant `FOR SHARE` (movements of one variant still run side by side, serialised by their lines); a merge takes both its variants `FOR UPDATE`, in code-point order of their ids; then the lines, by branch and then variant, in code-point order (JavaScript's string order, SQL's `COLLATE "C"`, never the database's default collation). After the wait, a movement reads its variant's status again: merged or archived, it's refused (STATE_CONFLICT) and makes no line; a merge reads the duplicate's lines again and finds any made since (PREVIEW_STALE).
- The order is written once, in `services/api/src/stock-ledger.ts` (`lockVariants`, `lockLine`, `lineOrder`), the one module that writes stock; Stage 2's reservations and Stage 4's pools take the same locks through it.
- `docs/INVARIANTS.md` T24's first bullet names the variant, pointing here.
Alternatives:
- **The variant first, before campaign.** Also free of deadlocks today (a merge takes no campaign), but it reorders T24's own list: Stage 4's close, which locks its campaign first, would have to take the variant before it.
- **Lock the duplicate's lines only, and have the merge also lock lines not yet made** (an insert of every branch's empty line). It writes a line at every branch for every merge, and a branch made after the merge started is still missed.
- **A Postgres advisory lock per variant** (`pg_advisory_xact_lock_shared`) instead of the row lock. The same place in the order, no write to the variant's row for each shared lock; worth it if variant rows become hot under Stage 2's reservations, with the same order.
Consequences:
- Every path that moves stock takes its variant's lock first; a merge waits for movements in flight, and movements of the two variants wait for a merge. At the pilot's scale a shared row lock per movement is cheap; Stage 2 measures it under its load test.
- To undo: revert the PR. Without the variant's lock, merges are unsafe and must not ship.
Links: spec §9, §19, §26; `docs/INVARIANTS.md` T22, T24; `docs/plans/stage-1-stock.md` sections 1 and 3; `tests/src/stock/merges.test.ts` ("races between a merge and a branch's movements (T24)").
Update 2026-12-10 (api lane, `api/st1-staff`): approved by the founder with PR #74 (decision card at `50e0f45`, 16:31 UTC), merged as `8b8710b`; `deploy-dev` applied migration 0011 (run 48593807160).

## ADR-042 · T24's lock order gains Stage 2's request, offer, reservation, purchase and pickup credential · 2026-12-10 · approved
Context: T24 says competing writes take their locks in one order: campaign, catalog variant (ADR-040), branch stock and pool, participation, finance rows. Stage 2 (`docs/plans/stage-2-api.md`) brings commands that lock objects T24 doesn't name: a request (its revisions, zone expansions, renewal and reserved state), an offer (its versions), a reservation, its purchase and its pickup credential. Without one order, a revision racing a reservation of the old revision, an offer's new version racing a reservation of the old version, a cancellation racing the deadline's sweep, or a code's reissue racing its redemption can deadlock or decide on a row read before another command changed it. Every command also takes, before any row lock, its receipt, the geography's and the switches' advisory locks (shared, for a command that only reads them) and the caller's grants `FOR SHARE` (`services/api/src/command.ts`, `grants.ts`).
Decision:
- **After the receipt, the shared advisory locks and the grants, T24's order becomes:** campaign, request, offer, catalog variant, branch stock and pool, reservation, purchase, pickup credential, finance rows. The reservation, the purchase and the credential take participation's place; Stage 4's participations share it. Nothing before the variant moves but the two objects inserted after campaign.
- Several rows of one kind are locked in code-point order of their ids (`COLLATE "C"`), as ADR-040 does for variants and lines.
- A command that finds its object through another (a redemption finds its reservation and line through the purchase) reads them first without a lock, takes the locks in this order, then reads their state again and refuses or retries on a change.
- The order is written once in the API's code (beside `services/api/src/stock-ledger.ts`'s), and each race the plan names has a test on real connections. `docs/INVARIANTS.md` T24's first bullet names the new objects, pointing here, in the first slice that takes them.
Alternatives:
- **The reservation before the stock line.** It would invert the order every stock movement already uses (the line, then nothing below it), so a release and a shelf sale could deadlock.
- **One advisory lock per request** instead of row locks on the request and its offers. Coarser, with the same place in the order; worth it only if offers on one request ever contend.
Consequences: Every Stage 2 command lists its locks in this order in its slice's plan; a slice that needs another object asks for an ADR first.
Links: spec §9, §14, §31; `docs/INVARIANTS.md` T23, T24, T25; ADR-040; `docs/plans/stage-2-api.md` sections 5 to 7.
Update 2026-12-10 (api lane, `api/st1-ci-checks`): approved by the founder with PR #80 (decision card at `72d66b4`, 21:55 UTC), merged as `85aade3`. `docs/INVARIANTS.md` T24's first bullet names the new objects in the first Stage 2 slice that takes them.

## ADR-043 · The December 10 specifications as sources, and how the five rank · 2026-12-10 · proposed
Context: On 10 December 2026 the founder delivered two implementation specifications: "Founder-managed product catalog & AI integration" V1.0 and "AI Shopping Intelligence" V1.1 (`docs/reference/ai-catalog-v1/`; editions `docs/mon-bro-catalog-ai-spec-v1.md` and `docs/mon-bro-ai-shopping-spec-v1.1.md`). Both call themselves refinements: "No new marketplace feature is introduced" (ai, status); the catalog spec "does not replace the marketplace's payment, geographic or brand specifications" (cat, status). They decide, against the build and UI/UX specs, who may see demand (cat §8; AI-04), that the three features never cross (ai §3; AI-02), that Studio owns the catalog and its photographs (cat §2 to §4; AI-03), and that AI guidance and voice are in V1 (AI-01, AI-05). ADR-017 ranks only the three V1 sources.
Decision: ADR-017 is amended:
1. A later explicit decision of the founder's wins.
2. The two December 10 specifications win over the build and UI/UX specs on what they explicitly decide: the catalog's identity model and photographs; merchants' product registration and missing-product submissions; who may see and answer demand; the isolation of the three features; AI guidance, voice search and their models; Founder Studio's catalog and AI modules.
3. Between the two, the catalog spec governs catalog identity, photos, registration, submissions and eligibility; the AI spec governs guidance, sessions, prompts, voice, models and AI operations. They were read side by side on 10 December 2026 and agree where they overlap.
4. Otherwise the build spec governs behaviour (money, stock, reservations, campaigns, refunds, the data model and the API's other contracts), the UI/UX spec screens and copy where it agrees with the build spec, and the brand guide the brand.
5. A spec's text beats its renders. The new specs' illustrative routes, tables and payloads are proposals ("adapt to existing repository conventions", ai §13; cat §11, §12): the repository's contract, tables and names stay its own.
6. What either new spec marks "proposed" is a default of FQ51 to FQ68 until the founder answers; where the sources are silent, `docs/QUESTIONS.md`'s default stands.
Alternatives:
- **Keep ADR-017 and treat the new specs as questions.** It would leave category dispatch, mixed results and shop photographs in force against the founder's newest written decisions.
- **Let the new specs win everywhere.** They say themselves that money, geography and brand stay with the V1 sources.
Consequences: `CLAUDE.md`, `docs/INVARIANTS.md` (T64 to T73 and five amended rules), `docs/TECH-DESIGN.md`, `docs/MILESTONES.md` and the journal's section 0 cite the new specs; FQ14 is answered by them. Each lane re-plans Stage 2 from `docs/plans/ai-catalog-r1.md`. To undo: revert the rulebook PR, which restores ADR-017 alone.
Links: `docs/plans/ai-catalog-r1.md` sections 1 to 4; ADR-017; spec §41.

## ADR-044 · Catalog v2, grown from Stage 1's catalog · 2026-12-10 · approved
Context: The catalog spec asks for families and exact variants in versions, category attribute schemas, aliases, shop types, approved media, branch registrations and reviewed submissions (cat §2, §3, §5, §6, §11). Stage 1 built `app.product` (what a variant is a pack of, in one category, its name and category fixed), `app.variant` (brand or grade, pack, net amount, unit, the unique `equivalence_key`, status `active`, `merged` or `archived`), `app.catalog_proposal` with its photos (accept, match or reject, FQ33) and `app.merchant_category` (a shop's declared categories) in migrations 0006 and 0010, with the merges of migration 0011. Spec §26 already lists `category_schema` and `alias`.
Decision:
- **Kept and reused:** `app.product` is the family and `app.variant` the exact or generic saleable entry; the variant's `equivalence_key` stays the comparison identity of Le Prix du Jour (cat §9.3).
- **New, as expansions only (T59):** versioned category attribute schemas; aliases; shop types and their categories (navigation only, cat §2.1); immutable versions of a variant's searchable content and of its image; approved catalog media with their rights; the catalog's lifecycle (draft, review, published, archived) beside Stage 1's status; branch registrations (branch, variant, condition, active, availability, confirmed at; one per branch, variant and condition); submissions that extend `app.catalog_proposal` with consent, "needs information", withdrawal and buyers' suggestions (FQ54, FQ55).
- **`app.merchant_category`** stays as the shop's declared scope, shown and verified in S03, and never gates demand (T65).
- **No `prod` exists yet** (`docs/TECH-DESIGN.md` section 8), so cat §14.2's migration of existing merchant records applies only to `dev`, which the api lane reseeds with synthetic entries (FQ56).
Alternatives:
- **New tables named as cat §11 proposes** (`catalog_products`, `branch_products`). They would duplicate Stage 1's tables and its merges, and the spec itself asks to adapt to the existing schema.
- **Registration by category or family.** The specs forbid it (cat §2.3, §16.2; FQ53).
Consequences: The api lane's Stage 2 gains two slices before its requests (`docs/plans/ai-catalog-r1.md` section 6.1). Stage 1's statuses keep their meaning; the lifecycle's columns come first, their checks after a backfill.
Links: cat §2, §3, §5, §6, §11, §14.2; spec §26; `db/migrations/0006_merchants.sql`, `0010_catalog.sql`, `0011_stock.sql`; ADR-040.
Update 2026-12-11 (api lane, `api/st2-catalog`): approved by the founder by decision card in the api thread (16:19 UTC), after Stage 2's contract merged (PR #96, `d059a8b`). Slice 2b builds on it in three PRs (`docs/plans/stage-2-catalog.md`), migrations 0014 to 0016.
Update 2026-12-11 (api lane, `api/st2-catalog-entries`): slice 2b became four PRs, the publishing part with no migration; part 1 merged as PR #100 (`85fef42`). Migration 0015 carries Stage 1's catalog over: every product becomes a published family and every variant a published variant (archived if it was), each at its own creation time with no operator, and a category without a schema gets version 1 from its products' specs.

## ADR-045 · The eligibility predicate in the authorization module · 2026-12-10 · approved
Context: Spec §4 routes a request "once per eligible category/branch pair", and Stage 2's api plan dispatches to "a branch in one of the request's zones that sells its category" (`docs/plans/stage-2-api.md`, slice 3). The catalog spec replaces that with a predicate over registered products, with "no category-only fallback", applied at notification, list, search, detail, offer draft and submission, and rechecked on every change (cat §8; AI-04).
Decision:
- One SQL function, written once in a migration, and one TypeScript caller in `services/api/src/authz/`, answer `eligible(branch, demand)` as cat §8.1 writes it. Dispatch, Demandes, notifications, search, detail, offer drafts and offer submission all ask it; nothing re-implements it (T6, T65).
- An ineligible branch's read answers NOT_FOUND, exactly like a missing object (T7). A branch's eligibility is recomputed through the outbox when a registration, zone, demand or catalog version changes, and access never waits for that job: the predicate runs at read time (T55).
- **The privacy matrix gains roles,** each denied on list, detail, notification payload and offer: `seller.category_only`, `seller.registration_pending`, `seller.registration_paused`, `seller.unavailable`, `seller.attribute_unknown`, `seller.wrong_condition` and `seller.wrong_zone`, with the further roles, AI-session and submission audiences that `docs/TECH-DESIGN.md` section 9 lists (an ineligible catalog version, an unapproved merchant, eligibility lost after a notification, an offer holder that lost it, unknown stock, plan zones matched only by committed or withdrawn participants).
Alternatives:
- **A dispatch table written once at publication.** Faster to read, but stale when a registration or zone changes, and the spec says never to rely on a cached notification.
- **The predicate in each module.** Breaks T6.
Consequences: Stage 2's dispatch is rewritten before it's built. Gate A's report shows CAT-01 to CAT-04 on `dev` (`docs/plans/ai-catalog-r1.md` section 6.5).
Links: cat §8, §11.2; ai §6.3, §7.2, §9.3, §14.2; spec §4, §5; T6, T7, T55, T65; `docs/TECH-DESIGN.md` section 9.
Update 2026-12-12 (api lane, `api/st2-catalog-photos`): approved by the founder by decision card in the api thread (03:27 UTC), before slice 2c (`api/st2-registrations`), which builds the predicate; its two ADRs are ADR-052 and ADR-053, reserved through the coordinator.

## ADR-046 · Catalog photographs as approved public derivatives · 2026-12-10 · approved
Context: ADR-010 puts merchandising derivatives in one public bucket, and ADR-006 and T50 say product photographs come only from shops. The catalog spec makes official photographs Studio's, with their rights recorded and labelled exact or representative, keeps shops' and buyers' uploads private, and shows an offer's actual-item photos apart (cat §4; AI-03).
Decision:
- A catalog image is uploaded in Studio, checked by the worker (actual type, dimensions, size, malformed content), stripped of its metadata (EXIF and GPS), and kept private as the original. Its square derivatives (160, 320, 640 and 1200 px, FQ56) go to ADR-010's public bucket only once Studio approves it, at paths versioned per image version.
- Each image records its checksum, rights basis and source, uploader, approver and time, its classification (exact or representative), its French alt text and its version.
- A revocation is Studio's own action, by the founder or an admin, recorded with its reason: the API stops serving the version's URL at once and every record that showed it falls back to another approved image or the labelled placeholder (T71, T72); the worker then removes the public derivative, and the private original is kept for the audit. Deleting any other storage object stays on `CLAUDE.md`'s ask-first list. A preview a chat app already fetched from a shared link can't be recalled.
- Shops' and buyers' reference photos stay in the private buckets, read by their submitter and Studio only; an offer's actual-item photos are read by the request's buyer and Studio only, through short-lived URLs (T14), shown apart from the official image. A shop's or buyer's photo becomes an official image only through Studio's approval with its own rights basis.
Alternatives: **Serve catalog images through the API.** Costs bandwidth on weak networks for images that are public by design.
Consequences: ADR-006's photograph line and T50 are amended. The pilot's catalog needs real photographs the founder has the right to use (FQ56).
Links: cat §4; ADR-006, ADR-010; T14, T50, T71, T72.
Update 2026-12-12 (api lane, `api/st2-catalog-photos`): approved by the founder by decision card in the api thread (03:27 UTC); slice 2p builds it as `docs/plans/stage-2-catalog-photos.md` plans it.

## ADR-047 · The AI module inside the API · 2026-12-10 · approved
Context: The AI spec names an orchestrator, language inference, embedding retrieval, a guidance renderer and a voice service (ai §2.1), and asks to "adapt to existing repository conventions rather than duplicate services" (ai §13). The API and the worker share one image (ADR-024).
Decision:
- The orchestrator, sessions and messages (versions, reserved message ids), validation, prompt and schema versions, the user-scoped cache and telemetry live in `services/api` as a module; indexing, image derivatives and audio cleanup are jobs in the worker. There's no separate AI deployable: ai §2.1's "services" are modules.
- One provider adapter per role (language, embedding, cloud speech), each with a fake adapter that every test uses; `ci` never calls the live provider.
- Cloudflare Workers AI's REST API is called from the API alone, with server-side credentials, once the founder approves it (FQ59).
Alternatives: **A separate AI service.** Another deployable, another network hop, and a second place where authorization could drift.
Consequences: Stage 2A builds it (`docs/plans/ai-catalog-r1.md` section 7). The privacy matrix and the leak scanner cover the AI routes like every other.
Links: ai §2, §4, §12 to §15; ADR-024; T67 to T69.
Update 2026-12-18 (api lane, `api/st2a-contract`): approved by the founder by decision card in the api thread (20:44 UTC, "Merge at 329a15e"), with PR #208, the api lane's Stage 2A plan (`docs/plans/stage-2a-api.md`), whose card named it approved.

## ADR-048 · pgvector for catalog embeddings, after exact, alias and full-text retrieval · 2026-12-10 · approved
Context: ADR-023 chose Postgres full-text search with `unaccent`. The AI spec adds semantic retrieval: "full-text search, approved aliases and pgvector cosine retrieval, with thresholds calibrated on actual queries" (ai §6.3), one vector per approved searchable catalog version (cat §7.2, §11.2). ADR-041, still to be written in Stage 2's search slice, departs from ADR-023 on requests and text folding.
Decision:
- Supabase's `vector` extension, in Paris with the rest of the data, holds 768-dimension vectors keyed by model and searchable hash, one per approved searchable version.
- Retrieval runs exact identifiers and aliases first, then full-text search, then cosine search; thresholds are calibrated on real queries.
- Embeddings never decide access (T65), and prices, stock and registrations never re-embed a product.
Alternatives: **A hosted vector database.** Another processor of the catalog and the queries, outside Paris.
Consequences: A Supabase extension and its migration in Stage 2A; the Supabase probe still proves the data API closed (T15). Amends ADR-023, and ADR-041 once it's written.
Links: ai §6.2, §6.3; cat §7.2, §11.2; ADR-023; T15, T65.
Update 2026-12-18 (api lane, `api/st2a-contract`): approved by the founder by decision card in the api thread (20:44 UTC, "Merge at 329a15e"), with PR #208, the api lane's Stage 2A plan (`docs/plans/stage-2a-api.md`), whose card named it approved.

## ADR-049 · Voice in two steps · 2026-12-10 · approved
Context: The AI spec wants on-device recognition where the device proves support, and consented cloud transcription otherwise (ai §11.1). T61 keeps the app to Expo Go's modules until Stage 5. Expo Go includes `expo-audio`, which records (Expo's documentation, read on 10 December 2026); speech recognition needs a native module Expo Go lacks (`expo-speech-recognition` needs a development build; FQ14 said so).
Decision:
- **From Stage 2A:** cloud transcription through the API (Whisper Large V3 Turbo, the spec's candidate, once the founder approves the provider, FQ59), recorded with `expo-audio` in Expo Go, after disclosure and consent; on the fake adapter until then, and with synthetic recordings only until counsel's review (FQ22).
- **From Stage 5's store builds:** on-device recognition through a native module, used only where the device reports on-device support (T61, T63), falling back to the cloud with consent.
Alternatives: **Wait for Stage 5 for all voice.** Leaves voice untested until the store switch, and the founder can't try it in Expo Go.
Consequences: `docs/LIMITATIONS.md` records the platforms' limits. T61 and T70 say so.
Links: ai §11, §16.1; T61, T63, T70; FQ14, FQ60.
Update 2026-12-18 (api lane, `api/st2a-contract`): approved by the founder by decision card in the api thread (20:44 UTC, "Merge at 329a15e"), with PR #208, the api lane's Stage 2A plan (`docs/plans/stage-2a-api.md`), whose card named it approved.

## ADR-050 · The stages re-planned for the catalog and AI · 2026-12-10 · proposed
Context: ADR-019 maps nine stages to the spec's milestones. The catalog spec's phases (cat §14.3) and the AI spec's build order (ai §19.1) put the catalog, registrations and strict access before any guidance. Stage 2's plans are merged but its requests, dispatch, offers and search aren't built.
Decision:
- **Stage 2, before its requests:** catalog v2 (ADR-044), Mes produits and submissions v2, and the predicate (ADR-045). Gate A gains CAT-01 to CAT-04 on `dev`.
- **Stage 2A, new, after Gate A:** AI guidance and cloud voice for Trouve-moi ça, with their Studio operations. No gate of its own: the founder tries each flow on `dev` as it lands, and Gate B's report carries Stage 2A's evaluation results.
- **Each feature's guidance in its own stage:** Le Prix du Jour's in Stage 3, on-device voice in Stage 5, Plans d'offre's in Stage 6, Plans d'achat's in Stage 7; the AI release gate, bulk import and the pilot's catalog in Stage 8.
Alternatives:
- **Everything in Stage 2.** Gate A would wait for the AI provider's approval and its account.
- **The catalog after Stage 2.** Stage 2's dispatch would be built by category, then rebuilt.
Consequences: `docs/MILESTONES.md` gains Stage 2A and each stage's additions; Gate A comes a few slices later (FQ64). Amends ADR-019.
Links: cat §14.3; ai §19.1; ADR-019; `docs/plans/ai-catalog-r1.md` sections 6 to 8.

## ADR-041 · Catalog search: published catalog versions only, folded by `app.fold` · 2026-12-11 · approved
Context: ADR-023 chose Postgres full-text search "with `unaccent`, a French configuration and a synonyms table over the catalog and requests". Since then, the catalog spec made search the catalog's alone: Trouve-moi ça's search finds published catalog entries, and a shop sees a request only through the eligibility predicate, never through search (cat §7, §8; FQ52, FQ53; T65, T66). The catalog has approved aliases of its own (cat §7.1), so a separate synonyms table would be a second list of the same thing. The API already folds text without an extension: `app.fold` (migration 0013) lowers, decomposes (NFKD), drops combining marks, spells œ, æ, ß, ø, đ and ł out, and turns every other character into one space; Stage 1's search text and the Studio list's query words are folded by the API's TypeScript `fold`, which `tests/src/db/switches.test.ts` proves equal to `app.fold` on 16 texts; the word-start match is `app.starts_a_word` (migration 0010). On 11 December 2026 the api lane measured it against `lower(unaccent(…))` with the same collapse, on 16 samples (Œufs frais, Crème fraîche, a "ﬁ" ligature, fullwidth Ｒｉｚ, Huile 0,75 L, Sac de 25 kg, Coca-Cola, L'huile d'arachide, Ça va, Straße, Łódź, Ventilateurs, Téléviseur 43", Savon de Marseille, pagne wax, Écranor 43EX1): identical on all 16 (the fresh review added five more, identical too, but for "²", which `app.fold` reads as 2 and `unaccent` drops). The French configuration over folded text stems words ("huil", "ventil") and keeps a model's code whole ("43ex1"), but splits "0,75" into 0 and 75.
Decision:
- **The index holds published catalog content only:** each family's and each variant's latest published version while the entry isn't archived, with its approved aliases, brand, model, grade and GTIN. Never a draft, a request, an offer, a thread, a submission, a storefront, a review, a phone or a buyer's words. Studio's own list (`listStudioCatalog`) also searches drafts, for Studio alone, through the same folding.
- **Folding is `app.fold`,** no extension: the same function at write and at query, so the index and the query can't fold apart. ADR-023's `unaccent` isn't installed.
- **Matching in three steps, in this order:** an exact identifier (GTIN, model code) first; then aliases and titles by word starts (`app.starts_a_word`, which already keeps a number from matching the start of a longer one); then the French full-text configuration over the folded text, for stems. Numbers and pack amounts match through the word-start step, never through the stemmer, which splits "0,75".
- **Results propose; the predicate decides** (T65): a result grants nothing, and every action rechecks at the action (spec §5). Search's counts of registered branches come with slice 2c.
- Built in part 4 (`api/st2-catalog-search`, migration 0016); ADR-048's pgvector step comes after the three steps, in Stage 2A.
Alternatives:
- **`unaccent`, as ADR-023 wrote.** Folds the same on the samples, but adds an extension to Supabase's project and to the probe's list, and its dictionary could change under an upgrade while `app.fold` stays in our migrations.
- **A synonyms table.** Duplicates the catalog's aliases, which Studio already approves per version.
- **Requests in the index,** as ADR-023 had it. A shop would find demand by words instead of by its registered products, which the catalog spec forbids.
Consequences: Amends ADR-023 (scope, folding and synonyms). The leak scanner's sentinels in a draft and in a never-published entry prove the public reads never return them (part 2's privacy rows; part 4's search rows). Measuring it under the `load` workflow before Gate D stays as ADR-023 says. To undo: revert part 4's PR, which is the only one building on it.
Links: cat §7, §8; ai §6.3; spec §5, §25; ADR-023, ADR-048; T65, T66; `db/migrations/0010_catalog.sql` (`app.starts_a_word`), `0013_switches.sql` (`app.fold`); `docs/plans/stage-2-catalog.md` section 4.
Update 2026-12-11 (api lane, `api/st2-catalog-publish`): approved by the founder with PR #104 (decision card at `205b48b`, 21:25 UTC), merged as `9a5702d`. Part 4 (`api/st2-catalog-search`, migration 0016) builds the index on it.

## ADR-051 · The catalog's editing rows in T24's lock order · 2026-12-11 · approved
Context: T24 says competing writes take their locks in one order, and ADR-042 set Stage 2's: campaign, request, offer, catalog variant, branch stock and pool, reservation, purchase, pickup credential, finance rows; "a slice that needs another object asks for an ADR first". Slice 2b locks rows T24 doesn't name. Part 1 (PR #100) locks a category `FOR NO KEY UPDATE` to save or publish its schema. Part 2 (`api/st2-catalog-entries`) locks a catalog entry to save or discard its draft, takes a family `FOR SHARE` to make a variant in it, and reaches these rows from two of Stage 1's commands: Studio's merge (ADR-040's variants and lines) now archives the duplicate's entry and discards its draft, and Studio's accept of a proposal locks the category to carry the new variant into the catalog. Part 3's publication will write Stage 1's variant row again. Without one order, a merge and a save, or a publication and a merge, could wait on each other in a cycle.
Decision:
- **The catalog's editing rows come after branch stock and pool, in this order:** catalog proposal (before the catalog variant), then, after branch stock and pool, catalog entry, catalog version, category. With ADR-042's: campaign, request, offer, catalog proposal, catalog variant, branch stock and pool, catalog entry, catalog version, category, reservation, purchase, pickup credential, finance rows. Several of one kind in code-point order (`COLLATE "C"`).
- As built in part 2: a save and a discard lock the entry (`FOR NO KEY UPDATE`), then write its draft; a variant's creation takes its family `FOR SHARE`; a merge locks its variants, then their lines, then archives the entry, then discards its draft; an accept locks the proposal, inserts its product and variant, then locks the category, and only inserts entries and versions after it (a match locks the proposal, then its variant `FOR SHARE`) (their foreign keys' `FOR KEY SHARE` waits for nothing an entry ever takes: entries are never locked `FOR UPDATE`). Part 1's schema save locks only the category; a publication first takes `FOR SHARE` the Stage 1 variants it carries over (those of a category migration 0015 left out because its schema versions were all drafts), then the category, and inserts their entries and versions after it.
- **Part 3's publication** locks the entry's Stage 1 variant, when it has one, before the entry, so it never waits for a variant while holding an entry.
- No commerce command (a request, an offer, a reservation, a pickup) locks an entry, a version or a category; they read published versions without a lock. `docs/INVARIANTS.md` T24's first bullet names the new rows, pointing here, once this is approved.
Alternatives:
- **The entry before the variant** (Studio's catalog first). The merge, which ADR-040 put in T24 with its variants first, would have to take the entry before its variants, and a branch's movement doesn't know its entry.
- **No lock on the entry in a merge**, leaving the duplicate's entry published. A merged variant would stay searchable and registrable (cat §2.3), against ADR-044.
Consequences: Part 3's plan lists its locks in this order; each new catalog command does too. To undo: revert part 2's PR, whose merge and accept are the only paths that join the two lists.
Links: spec §9, §19, §26; cat §2.3, §3.2; `docs/INVARIANTS.md` T24; ADR-040, ADR-042, ADR-044; `services/api/src/catalog-entries.ts` (`lockEntry`), `studio-merge.ts`, `studio-catalog.ts`; `docs/plans/stage-2-catalog.md` section 2.3.
Update 2026-12-11 (api lane, `api/st2-catalog-publish`): approved by the founder with PR #104 (decision card at `205b48b`, 21:25 UTC), merged as `9a5702d`; `deploy-dev` applied migration 0015 (run 48879111802). `docs/INVARIANTS.md` T24's first bullet names the catalog's rows, pointing here; part 3's publication and archive take them in this order (`docs/plans/stage-2-catalog.md` section 3).

## ADR-054 · The photo library's image in T24's lock order · 2026-12-12 · approved
Context: T24 says competing writes take their locks in one order, and ADR-042 asks a slice that locks another object for an ADR first. Slice 2p (`api/st2-catalog-photos`, ADR-046) adds `app.catalog_image`, and four writers lock its rows: Studio's decision and revocation (`services/api/src/catalog-images.ts`), the worker's record of the squares (`catalog-image-jobs.ts`), and the database's trigger that checks a version's image (`app.check_catalog_version_image`, migration 0017), which takes it `FOR SHARE` when a version naming it is written or published. A publication already holds the entry, its Stage 1 variant and the category (ADR-051) when it writes the version, so the image comes after them; an approval of an exact image must make sure its variant isn't archived meanwhile.
Decision:
- **The library's image comes after the category:** campaign, request, offer, catalog proposal, catalog variant, branch stock and pool, catalog entry, catalog version, category, catalog image, reservation, purchase, pickup credential, finance rows. Several images in code-point order (`COLLATE "C"`).
- As built: a save or a publication reads its image without a lock and the trigger takes it `FOR SHARE` after the version's write, so a revocation committed meanwhile refuses the write, which the API answers as its own check would (INVALID_REQUEST naming `image`, or CATALOG_CHECKS_FAILED naming `image`); an approval of an exact image takes its variant's entry `FOR SHARE`, then the image `FOR NO KEY UPDATE`; a revocation takes the image `FOR NO KEY UPDATE` and its replacement `FOR SHARE`, in code-point order, and writes no version (T64); the worker takes the image alone. Images are never locked `FOR UPDATE`, so a version's foreign key (`FOR KEY SHARE`) waits for none of these.
- `docs/INVARIANTS.md` T24's first bullet names the catalog image, pointing here, once this is approved.
Alternatives:
- **The image before the entry**, locked by a save before it writes. A publication would then have to take the image before its Stage 1 variant and entry, though it learns which image only by reading the draft under the entry's lock.
- **No lock on the image in the API, the trigger alone.** A revocation and an approval of an exact image could then interleave with an archive of its variant, and two revocations naming each other as replacement could both commit.
Consequences: the photo library's commands and the version's trigger take their locks in this order; a later command that locks an image does too. To undo: revert slice 2p's PR, whose commands and trigger are the only ones that lock an image.
Links: spec §9, §19, §26; cat §4.1 to §4.3; `docs/INVARIANTS.md` T24, T64, T71; ADR-042, ADR-046, ADR-051; `services/api/src/catalog-images.ts`, `catalog-entries.ts` (`chosenImage`, `writeDraft`), `catalog-publish.ts`, `catalog-image-jobs.ts`; `db/migrations/0017_catalog_images.sql`; `docs/plans/stage-2-catalog-photos.md` section 3.
Update 2026-12-12 (api lane, `api/st2-registrations`): approved by the founder with PR #118 (decision card at `8cabb16`, 05:30 UTC), merged as `659a55b`. `docs/INVARIANTS.md` T24's first bullet names the catalog image, pointing here.

## ADR-052 · Stock lines by branch, variant and condition · 2026-12-12 · approved
Context: T22 says "stock belongs to a branch and a variant", and Stage 1's lines (`app.branch_stock`, migration 0011) are keyed by branch and variant. The catalog spec registers a variant at a branch in a condition (cat §11: `branch_products`, "unique branch + product + condition"; the contract's `BranchProduct`), a request accepts new, used or either (spec §4), and from slice 5 a reservation takes its units from a line (T23). With lines that don't know the condition, a used unit could be offered or reserved as new (`docs/plans/stage-2-api.md` section 13, R13), and M11's counts would add new and used goods together.
Decision:
- **A stock line is a branch's stock of one variant in one condition,** `new` or `used`. Every line and movement Stage 1 recorded is new (M11 has no condition). A movement names its line's condition; a merge moves each condition's line to the target's line in the same condition (one `merge_out` and one `merge_in` per branch and condition).
- **Expand, then contract (T59).** Slice 2c's first PR (migration 0018) adds `condition` with the default `new` to `app.branch_stock` and `app.stock_move` (every existing row backfilled by it), a unique key on branch, variant and condition and the movements' foreign key on it, and replaces the ledger's rules to match a line by all three; Stage 1's two-column primary key, the movements' two-column foreign key and their `(branch_id, variant_id, version_after)` key stay, so a branch holds one condition per variant until the next step. Slice 2c's second PR (migration 0019), once the first one's code runs on `dev`, drops those three keys and the two defaults. Nothing is deleted.
- **The contract, additive:** `StockLine` and `StockMovement` gain `condition`; each movement a branch records gains an optional `condition` (`new` when left out, so Stage 1's clients work unchanged); `listBranchStock` and `listStockMovements` gain a `condition` filter.
- `docs/INVARIANTS.md` T22's first bullet reads "a branch, a variant and a condition", pointing here, once this is approved.
Alternatives:
- **Used goods as their own catalog variants.** Studio would publish a used twin of every variant, against cat §2.1's identity model, and a request for either condition would span two identities.
- **The condition on the registration only, lines untouched.** Slice 5 could then take a used unit for a new reservation (R13).
- **One migration that swaps the keys at once.** Between `deploy-dev`'s migration and the API's deploy, Stage 1's code (`stock-ledger.ts`'s `ON CONFLICT (branch_id, variant_id)`) would fail; T59 asks for the expand step first.
Consequences: every path that moves stock names the condition; slice 5's reservations take the line of the offer's condition; M11 can show used stock once the app lane's frames do. To undo before the contract step: revert the first PR (every row is new). After it: a migration putting the two-column keys back, possible only while no branch holds two conditions of one variant.
Links: spec §4, §9, §26; cat §5.1, §11, §12.1; `docs/INVARIANTS.md` T22, T23, T59; ADR-040; `db/migrations/0011_stock.sql`; `services/api/src/stock-ledger.ts`, `stock.ts`, `studio-merge.ts`; `docs/plans/stage-2-registrations.md` section 2.
Update 2026-12-13 (api lane, `api/st2-eligibility`): approved by the founder by decision card in the api thread (02:01 UTC), with PR #124, whose merge the founder approved again at its new head `6df7ed7` (02:34 UTC); merged as `9abb5d0`, whose `deploy-dev` applies the expand step (migration 0018). `docs/INVARIANTS.md` T22's first bullet names the condition, pointing here. The contract step is part 2's migration 0019 (`docs/plans/stage-2-registrations.md` section 6).

## ADR-053 · The branch's registration in T24's lock order · 2026-12-12 · approved
Context: T24 says competing writes take their locks in one order, and ADR-042 asks a slice that locks another object for an ADR first. Slice 2c adds the branch's registration of a variant in a condition (`app.branch_product`, cat §5, §11). It races a variant's archive (`archiveCatalogEntry`, which holds the Stage 1 variant `FOR UPDATE`, ADR-051) and merge (`mergeVariants`, both variants `FOR UPDATE`, ADR-040), two batches changing it at once, and later an offer's draft and submission (slice 4) and a reservation (slice 5), which must read it active. Slice 2d's approval with consent registers the approved variant at the shop's branch in the approval's command.
Decision:
- **The registration comes after the catalog variant and before branch stock and pool:** campaign, request, offer, catalog proposal, catalog variant, branch registration, branch stock and pool, catalog entry, catalog version, category, catalog image, reservation, purchase, pickup credential, finance rows. Several in code-point order (`COLLATE "C"`).
- As slice 2c builds it: a registration batch takes its variants `FOR SHARE` (as a stock movement does), then the registrations it changes `FOR NO KEY UPDATE`, and reads each variant's entry after the locks, so an archive or a merge in flight is waited for and then found; a change batch takes the registrations' variants `FOR SHARE`, then the registrations; a merge, holding both variants `FOR UPDATE`, takes the duplicate's and the target's registrations, then the lines, then the entry. Slice 2d's approval takes the proposal, the variant, then the registration; slice 4's offer takes its request and offer, the variant `FOR SHARE`, the registration `FOR SHARE`, then the line.
- `docs/INVARIANTS.md` T24's first bullet names the registration, pointing here, once this is approved.
Alternatives:
- **The registration after the line.** An offer would take the line before knowing its registration is still active, and a pause racing it could deadlock with a merge.
- **An advisory lock per branch.** Coarser: every batch at a branch would wait for any other, and a merge would take one per branch it touches.
Consequences: Mes produits' commands, merges, 2d's approval and slice 4's offers list their locks in this order in their plans. To undo: revert slice 2c's first PR, whose commands are the only ones that lock a registration until slice 2d.
Links: spec §9, §26; cat §5.3, §11.1; `docs/INVARIANTS.md` T24; ADR-040, ADR-042, ADR-051, ADR-054; `docs/plans/stage-2-registrations.md` section 3.
Update 2026-12-13 (api lane, `api/st2-eligibility`): approved by the founder by decision card in the api thread (02:01 UTC), with PR #124 (merged as `9abb5d0`), which builds the order as the Decision says (`services/api/src/branch-products.ts`, `studio-merge.ts`). `docs/INVARIANTS.md` T24's first bullet names the registration, pointing here.

## ADR-055 · The catalog suggestion in T24's lock order · 2026-12-13 · approved
Context: T24 says competing writes take their locks in one order, and ADR-042 asks a slice that locks another object for an ADR first. Slice 2d's second part adds a buyer's suggestion of a product the catalog lacks (`app.catalog_suggestion`, cat §6.3; FQ55), answered by its buyer and decided by Studio, which can race; its resolution names a published family or variant, whose archive can race it (ADR-051).
Decision:
- **The catalog suggestion comes right after the catalog proposal:** campaign, request, offer, catalog proposal, catalog suggestion, catalog variant, branch registration, branch stock and pool, catalog entry, catalog version, category, catalog image, reservation, purchase, pickup credential, finance rows. Several in code-point order (`COLLATE "C"`).
- A buyer's answer locks the suggestion alone. Studio's resolution locks it `FOR UPDATE`, then the entry it names: a variant's Stage 1 row (`app.variant`) `FOR SHARE`, one variant at a time. A merged variant names the one it became; its lock is let go first (a savepoint rolled back), since a merge locks both its variants for update in code-point order, even one already merged (a stale preview), and holding the merged one while waiting for its target could close a cycle. Then the `app.catalog_entry` it ends at `FOR SHARE` (a family's entry alone). An archive locks `app.variant` and then `app.catalog_entry` for update, in the same order, so one in flight is waited for; the entry is read after the locks and the clock. A proposal's or a suggestion's exchanges and photos are inserted under its lock and never locked themselves.
- `docs/INVARIANTS.md` T24's first bullet names the suggestion, pointing here, once this is approved.
Alternatives:
- **A suggestion as a kind of proposal,** one table with its merchant, branch and proposer made nullable: the shop's backstops and every reader's joins would loosen, and a buyer's row would sit where shops' readers look.
- **No lock on the entry:** a resolution could name an entry archived in the same instant; the buyer would then find it archived before publishing, which is harmless, but the order costs nothing to keep.
Consequences: slice 2d's second part and anything later that locks a suggestion list their locks in this order in their plans. To undo: revert slice 2d's second part, the only code that locks a suggestion.
Links: cat §6.3, §11.1; `docs/INVARIANTS.md` T24; ADR-042, ADR-051, ADR-053; `docs/plans/stage-2-submissions.md` section 3.

Update 2026-12-13 (api lane, `api/st2-suggestions`): approved by the founder by decision card in the api thread (18:25 UTC), with PR #133 (slice 2d's part 1, merged as `b0bec65`). `docs/INVARIANTS.md` T24's first bullet names the catalog suggestion, pointing here; slice 2d's part 2 (`services/api/src/suggestions.ts` `lockResolution`) builds it.

## ADR-056 · A branch photo's public copy, removed by the worker · 2026-12-16 · approved
Context: ADR-010 puts branch photos' merchandising derivatives in the one public bucket, made by the worker. Slice 7 shows a published storefront to anyone, signed in or not (W03, B31; `docs/plans/stage-2-storefront.md`), and the site renders W03 on its server, so a storefront's photos need URLs that a phone, the site and a chat app's preview of a shared link can all fetch, with no session. A public copy has to go when the shop takes the photo off (M20, F25) or the storefront stops being published. ADR-046 approved the worker's removal of a revoked catalog image's public squares alone; any other deletion of a stored object is on `CLAUDE.md`'s ask-first list.
Decision:
- **Public copies only of a published storefront's photos.** The worker makes an attached photo's public copy (one JPEG, its longer side at most 1 200 pixels, no metadata) from its checked copy, only while its branch shows its photos (`storefrontPhotosShown` in the authorization module: its storefront published, `storefrontPublished`, that is its merchant's verification approved or restricted and the branch there when Studio decided, FQ88; and neither the branch nor its merchant suspended from S14, FQ89's default). A photo's copies are numbered, a new number each time they're made, so a URL never serves two pictures; each is put with an hour's `Cache-Control`, as the catalog's are.
- **The worker removes them on its own,** with no one's yes each time, when the photo is taken off, its branch or merchant is suspended, or its branch is no longer published. The public page stops naming a photo's URL in the same transaction that takes it off or suspends it, since every read asks again; for those two, the command queues the removal and the worker runs it within moments. A branch that leaves publication by any other path (none exists in Stage 2) is caught by the worker's hourly look, so its copies may stay up to an hour. A cache of Mon Bro's own host may serve a removed copy up to an hour longer, and a copy a chat app or another site already fetched can't be recalled. A copy whose put reaches Storage after its removal (a worker stalled past its lease) is removed again, by the worker that put it and, an hour on, by the hourly look.
- **The private copies stay:** the upload's checked copy and the photo's record are kept for the branch's history (F25) and Studio's evidence (spec §19), as today.
- This approves that removal alone. Deleting any other stored object stays on `CLAUDE.md`'s ask-first list.
Alternatives:
- **Ask the founder before each removal:** a photo a shop took off, perhaps by mistake or showing a person, stays public until the founder answers.
- **No public copy, signed URLs for everyone:** nothing to remove, but every photo would go through a URL that expires within the hour, so a shared link's preview loses its photo, and a weak connection loads it through the API's signing each time (ADR-010's reason for public derivatives).
Consequences: slice 7's part 2 (`api/st2-storefront-photos`, migration 0031) builds it. A storefront's photos appear on W03 and B31 once the worker has made them, moments after Studio's approval or the shop's change; the site's `img-src` names the storage host (the web lane's slice 5). To undo: revert part 2; the copies it made stay in the public bucket until the founder approves their removal.
Links: spec §18, §19, §25; ux B31, W03, M20; ADR-010, ADR-046; FQ88, FQ89; T14, T50.
Update 2026-12-17 (api lane, `api/st2-storefront-photos`): approved by the founder by decision card in the api thread (00:20 UTC, "Approve: worker deletes it"), with PR #177 (slice 7's part 2), which builds it (`services/api/src/branch-photo-jobs.ts`). FQ89's default adds a suspension from S14 to what takes a photo off the public page and has its copies removed.

## ADR-057 · The support case in T24's lock order · 2026-12-17 · approved
Context: T24 says competing writes take their locks in one order, and ADR-042 asks a slice that locks another object for an ADR first. Slice 8's part 1 (`docs/plans/stage-2-support.md` section 2) adds the support case (`app.support_case`, spec §17; B30, S04): its buyer adds to it and appeals it, Studio's support takes, notes and writes, and an admin resolves it (FQ71), which for a pickup problem lifts its reservation's hold with a new deadline (FQ73) or cancels the reservation, releasing its units once. Those commands race each other on one case, and a resolution races the buyer's cancellation, the counter's handover and the deadline's release on the reservation it holds.
Decision:
- **The support case comes first,** before the campaign: support case, campaign, request, offer, catalog proposal, catalog suggestion, catalog variant, branch registration, branch stock and pool, catalog entry, catalog version, category, catalog image, reservation, purchase, pickup credential, finance rows; the buyer's uploads last, as ADR-042's slices take them. Several cases in code-point order (`COLLATE "C"`).
- A command on a case locks it `FOR UPDATE`, then what its step touches in ADR-042's order: a resolution of a pickup problem not resolved, the request `FOR NO KEY UPDATE` and the reservation `FOR NO KEY UPDATE`, with, for `reservation_cancelled` alone, the variant `FOR SHARE` and the line `FOR UPDATE` between them, as a cancellation takes them (`hold_lifted` and `closed` move no units, so they leave the line to the counter). Opening a case about a subject locks its request and, for a reservation, the reservation (the case is new), the buyer's uploads last, so two cases on one reservation are decided by the reservation's lock before the unique indexes have to. The clock is read after the locks (T1).
- **Nothing locks a case after anything else.** A cancellation, the handover and the deadline's release read the hold on the reservation (`on_hold`), never the case; at commit, `app.check_reservation_whole` (a reservation's writes) and `app.support_case_kept_whole` (a pickup problem's opening and resolution, each under the reservation's lock) check that a hold and its case agree.
- `docs/INVARIANTS.md` T24's first bullet names the support case, pointing here, once this is approved.
Alternatives:
- **The case after the pickup credential:** a resolution would lock the reservation's objects first and the case last, so the case's own steps (take, note, message) and its resolution would take their first lock on different rows, and a resolution would read the case's state only after holding the stock line.
- **No lock on the case, its version alone:** two steps on one case would both read version n and one would fail on the unique version check at commit, as a 500 rather than a VERSION_CONFLICT.
Consequences: slice 8's three parts list their locks in this order in their plans; part 2's account access and part 3's report decisions ask again if they lock an object this doesn't name. A `reservation_cancelled` release is the reservation's in the ledger, as every reservation's move is (a cancellation's, the deadline's): its recorder the reservation's buyer, with the admin's key and request, while the audit trail names the admin and the reason under the same request. To undo: revert part 1, the only code that locks a case.
Links: spec §14, §17, §19; ux B30, S04; `docs/INVARIANTS.md` T22, T24, T25; ADR-042; FQ71, FQ73; `docs/plans/stage-2-support.md` section 2.3.
Update 2026-12-17 (api lane, `api/st2-accounts`): approved by the founder by decision card in the api thread (03:34 UTC, "Merge at 2c370d7"), with PR #180 (slice 8's part 1), which builds it (`services/api/src/support-cases.ts`, `services/api/src/studio-support.ts`). T24's first bullet names the support case.

## ADR-058 · An account access in T24's lock order, and what it allows · 2026-12-17 · approved
Context: T13 lets Studio's support see masked identifiers by default and "open more only through a case with a recorded reason"; spec §32 asks for case-scoped access, a reasoned audit and least privilege, and old sessions revoked on recovery. The contract's part 4 (PR #96) declares S04's account operations: an access opened for one of the account's cases, which "lasts an hour and is the operator's own", a revocation that "ends every session of the account opened", and a recovery or deletion request recorded. ADR-057 asked part 2 to ask again for any object it locks beyond the case. Part 2 (`api/st2-accounts`, `docs/plans/stage-2-support.md` section 3) locks the account and its sessions, and the contract leaves two things open: whether an access outlives its case's resolution, and whether "every session" includes a Studio session of a staff member's account.
Decision:
- **Locks:** an action through an access takes its support case `FOR UPDATE` first (ADR-057), then the account (`app.app_user`) `FOR NO KEY UPDATE`, as the counter's turn already takes it before the purchase (slice 6), then the account's app sessions `FOR UPDATE` in code-point order; the clock after them (T1). Opening an access takes the case alone. Nothing takes a case after an account, nor an account after a session: refreshing and signing out take only the session and its tokens. In T24's whole order: support case, account, the account's app sessions, then campaign and the rest as ADR-042 says.
- **An access ends at its hour, or when its case is resolved,** whichever comes first, and an appeal that reopens the case never revives it (an access is live only while its case wasn't resolved at any time since it opened). After that, reading the account or acting through the access answers STATE_CONFLICT, a retry under the same key too, and the operator opens a new access, with a reason, through a case that isn't resolved. A case's reason for the access ends with it (T13). The rule is one function of the authorization module (`accessLive`, T6), and the database's trigger on each action says the same.
- **An operator never opens their own account** (FORBIDDEN, and a check in the table): their own matter goes through another operator. A colleague's account opens like any other, through a case.
- **The masked search is limited per operator:** 20 searches in 10 minutes, then RATE_LIMITED, so that walking its masked answers, digit by digit, into a whole number takes many searches, each audited (T13): about 140 for one account at worst, over an hour at this limit. That is a brake and a trail, not a wall: Studio's support is trusted staff, and FQ75 (four to eight final digits, its default standing) is the founder's to tighten.
- **A revocation ends the account's app sessions** that exist at its clock (T1). A Studio session of a staff member's account stays `ops`'s alone (its second factor reset or its role revoked, as today), so Studio's support can't sign an admin out of Studio (spec §32's least privilege). The account's active sessions, in S04, are its app sessions. Known limits, by commit order: a sign-in committed while the revocation runs stays (S04 counts it after), and a request authenticated before the revocation commits may still finish.
- **The account's state** (active, recovery requested, deletion requested) is its last recorded action's: nothing Studio does writes the account's own row, so the buyer's profile version never moves under them.
Alternatives:
- **An access that lasts its hour whatever its case:** an operator could keep reading an account after the matter that justified it is settled.
- **Every session, Studio's included:** a support operator could end an admin's Studio session; S04's "sessions" count would mix the app's and Studio's.
- **The account's lock before the case:** an access's steps write to its case, so the case's lock would come second for them and first for part 1's steps on the same case.
Consequences: part 2 builds it (migration 0033, `services/api/src/studio-accounts.ts`, `services/api/src/authz/decide.ts`, `services/api/src/read-limits.ts`); the contract's descriptions of the six operations and `StudioAccount.active_sessions` say so. Once approved, T24's first bullet names the account and its sessions after the support case. To undo: revert part 2, the only code that locks an account's sessions for Studio.
Links: spec §19, §32; ux S04; `docs/INVARIANTS.md` T13, T24; ADR-057; FQ75; `docs/plans/stage-2-support.md` section 3.

Update 2026-12-17 (api lane, `api/st2-moderation`): approved by the founder by decision card in the api thread (06:42 UTC, "Merge at 1d25234"), with PR #183 (slice 8's part 2), which builds it (`services/api/src/studio-accounts.ts`, `services/api/src/authz/decide.ts`, migration 0033). T24's first bullet names the account and its app sessions after the support case.

## ADR-059 · The thread message in T24's lock order · 2026-12-17 · approved
Context: T24 says competing writes take their locks in one order, and ADR-057 asked slice 8's part 3 to ask again for any object it locks that T24 doesn't name. Part 3 (`api/st2-moderation`, `docs/plans/stage-2-support.md` section 4) lets an admin hide a reported thread message (spec §19; S04), and a thread's side report a message. A report must not land on a message Studio hid in the same instant, two decisions on one message's two reports must not both decide it, and a hiding must leave no copy of the text in another caller's stored answer (T13, T54): the message's send keeps its answer in the author's receipt, as a review's hiding finds the branch's response receipt holding the review's text (FQ91). So part 3 locks a thread message, which no command locked before, and rewrites another caller's committed receipt.
Decision:
- **The thread message comes after the offer:** support case, account, the account's app sessions, campaign, request, offer, thread message, catalog proposal and the rest as ADR-042, ADR-051, ADR-053 to ADR-055 say. Every command still takes its own receipt, the shared advisory locks and the caller's grants `FOR SHARE` first (ADR-042).
- **A report** (reportThreadMessage) takes, after its grants, the message `FOR SHARE`, then asks the policy and reads the clock again (T1): a report waiting on a hiding answers STATE_CONFLICT once it commits, and one that waited on a decision is received at the server's time after it. A message's reports are new rows of their message, locked only under it; the database's checks (`app.check_thread_message_report`, `app.keep_thread_message_report`, migration 0034) take the message `FOR SHARE` too, under the lock the command already holds.
- **A decision** (decideStudioMessageReport) takes the message `FOR NO KEY UPDATE`, then the clock and the policy; then its reports not decided, then, for a hiding, the author's committed `sendThreadMessage` receipt `FOR UPDATE`, rewritten with the body emptied. A review's decision (decideStudioReviewReport) takes the review's purchase (ADR-042), then the report, then, for a hiding, the branch's committed `respondToReview` receipts `FOR UPDATE`, rewritten without the review's text.
- **Another caller's committed receipt is last of all.** Nothing locks a receipt and then anything else: a command's own new receipt is an uncommitted row no decision reads (it rewrites only answers committed), and a retry reads its committed receipt without a lock (`services/api/src/command.ts` `reserve`), then answers through its finish, which reads the message or the review as it is now (`hiddenSince`).
Alternatives:
- **The message before the request:** a send takes the request `FOR SHARE` first (to read it open, T65); a report of a message would then take its first lock on the message and a send on the request, and a future command touching both would have to choose.
- **Lock the thread instead of the message:** every report, send and decision on any message of a busy thread would queue on one row, and a decision would still need the message's row to hide it.
- **Leave the receipt as it was:** a retry would answer empty (its finish reads the message now), but the text would stay in a stored answer after Studio hid it, against T13 and the journal's follow-up from PR #158.
Consequences: part 3 builds it (migration 0034; `services/api/src/threads.ts` `reportThreadMessage`, `services/api/src/studio-moderation.ts` `decideStudioMessageReport`, `decideStudioReviewReport`, `rewriteAnswers`); the races are tested on real connections (`tests/src/requests/threads.test.ts`: a report waiting on a hiding, a hiding then a report and two decisions in turn, a report's clock after the lock; `tests/src/counter/reviews.test.ts`: a decision and a report, or two decisions, on the review's purchase). Once approved, T24's first bullet names the thread message after the offer. To undo: revert part 3, the only code that locks a thread message or rewrites another caller's receipt.
Links: spec §19, §20; ux S04; `docs/INVARIANTS.md` T1, T13, T24, T54; ADR-042, ADR-057; FQ91; `docs/plans/stage-2-support.md` section 4.3.

Update 2026-12-17 (api lane, `api/st2-request-moderation`): approved by the founder by decision card in the api thread (18:29 UTC, "Merge at c9b41ed"), with PR #187 (slice 8's part 3), which builds it (`services/api/src/threads.ts` `reportThreadMessage`, `services/api/src/studio-moderation.ts`, migration 0034). T24's first bullet names the thread message after the offer.

## ADR-060 · The API deletes voice recordings once transcribed, and a sweep within 24 hours · 2026-12-18 · approved
Context: T70 keeps a cloud recording in private storage only while it's processed: deleted after processing, and within 24 hours after a failure (FQ60; ai §16.1). Stage 2A's voice slice (`docs/plans/stage-2a-api.md` section 6) keeps each recording in its own table, `app.voice_recording`, with its object at `monbro-private/voice/<id>` (T14, T15); an `app.upload` belongs to a merchant, holds only images and PDFs (migration 0007) and follows FQ40's discard rules (0009), so a recording isn't one. Deleting stored objects needs the founder's yes (`CLAUDE.md`, "Git"), as ADR-056 had for the branch photos' public copies.
Decision:
- **When its transcription ends,** whatever the outcome (a transcript, `AUDIO_UNCLEAR`, `AUDIO_TOO_LONG`, a refused type or size, or the provider's failure), the API records the outcome in the recording's row, commits, then deletes its object and records when Storage removed it (`removed_at`), as 0009 orders a discard. A provider's failure means the person records again; nothing is kept for a retry.
- **A sweep,** a worker job every 15 minutes, takes every recording whose object isn't removed 23 hours after its upload URL was issued (an upload never transcribed, a removal that failed), marks it failed (`expired`) and deletes its object, so none outlives 24 hours. Turning the voice switch off has the sweep delete the pending ones at once.
- **Nothing else:** the job deletes only objects under `monbro-private/voice/`; every upload keeps FQ40's rules.
- Deleting Mon Bro's copy proves nothing about the provider's; counsel checks its terms (FQ22). The transcript stays with its session for its draft's or request's life (T70).
Alternatives:
- **Keep recordings until an operator deletes them by hand:** breaks T70's 24 hours, and each deletion would need its own yes.
- **Keep a failed recording for a retry until the 24 hours:** saves the person a new recording after a provider's timeout, but keeps a voice longer than the work needs; the sweep alone would then carry T70's limit.
- **Send the audio in the transcription request itself, never stored:** nothing to delete, but a retry on a weak connection uploads it again, and T70 and ai §16.1 plan temporary storage.
Consequences: the voice slice builds it, with tests under a fake clock: the object gone after a transcript, after `AUDIO_UNCLEAR`, after a provider's failure, and by the sweep before 24 hours for one never transcribed. To undo: revert the slice's deletion and sweep; recordings already deleted stay deleted, and any kept after would need a new decision against T70.
Links: ai §11.1, §16.1; `docs/INVARIANTS.md` T13, T14, T15, T70; ADR-049, ADR-056; FQ22, FQ40, FQ60, FQ96.
Update 2026-12-18 (api lane, `api/st2a-contract`): approved by the founder by decision card in the api thread (20:44 UTC, "Merge at 329a15e"), with PR #208, the api lane's Stage 2A plan (`docs/plans/stage-2a-api.md`), whose card named it approved. Correction to its context: since migration 0023, an `app.upload` of a buyer's purpose (`request_photo`, `case_evidence`) has no merchant, so the reason a recording isn't an upload is the rest of the sentence: uploads hold images and PDFs, each with a checked copy, under FQ40's discard rules, while a recording keeps one object, deleted as its transcription ends.

## ADR-061 · The guidance session and the month's AI spending in T24's lock order · 2026-12-19 · approved
Context: T24 says competing writes take their locks in one order, and ADR-057 asked each later slice to ask again for any object it locks that T24 doesn't name. Stage 2A's slice 2 locks two new kinds of row (`docs/plans/stage-2a-api.md` section 4, `docs/plans/stage-2a-budget.md`). Part 2 (`api/st2a-ai-budget`, migration 0037) charges each model call's cost to its month, `app.ai_budget_month`, one row per month in UTC for the whole database, so that each of the 50, 80 and 100 % thresholds is crossed once and the 100 % crossing stops every model call until the next month starts (ai §15.3; FQ63, FQ98; T69). Every charged call in every workflow takes that row. Part 3 (`api/st2a-ai-module`) takes a guidance session's row for each message, to check its version and lease the message (ai §4.2), then reads what its mode may read: a lead's request and offer for a merchant's mode (T65, rechecked at every message).
Decision:
- **The guidance session comes after the account's app sessions:** support case, account, the account's app sessions, guidance session, campaign, request, offer, thread message and the rest as ADR-042, ADR-051, ADR-053 to ADR-055 and ADR-059 say. A session's command takes the session `FOR UPDATE`, then what its mode reads `FOR SHARE`, then the clock (T1). No command locks two sessions. Every command still takes its own receipt, the shared advisory locks and the caller's grants `FOR SHARE` first (ADR-042).
- **The month's AI spending comes last of all,** after every other row a transaction locks, another caller's committed receipt included: this amends ADR-059's "another caller's committed receipt is last of all", which stays last but for the month. Nothing is locked after it: every charge comes at the end of its transaction, and a transaction that charges twice (an embedding, then a language call) locks nothing else between its charges. `recordUsage` (`services/api/src/ai/budget.ts`) makes the month's row if it has none (`INSERT … ON CONFLICT DO NOTHING`, which waits for a first charge running beside it), takes it `FOR UPDATE`, then reads the clock (T1), writes the usage row and the new spend, and sets each threshold the charge crossed at that time. A call that costs nothing (the test adapter, the cache's answer) takes no lock.
- **A month that turns while a charge waits** is charged in the month it turned to: the later month's row locked after the earlier's (months in their order, as several of one kind in code-point order), the earlier keeping what it had.
- **Asking whether a workflow may call a model takes no lock:** `app.ai_available(key, at)` reads the month's row as it is. A call that started while another charge stopped the month is still charged when it ends, past the limit; FQ98's one call at a time per account bounds that overrun to the calls running at the stop.
- **No lock is held during a model call:** part 3's orchestrator leases the message in one transaction, calls the provider with no transaction open, then charges and applies the answer in another, the session first and the month last.
Alternatives:
- **The month first, as the shared advisory locks are:** every AI command in the database would queue on one row for the whole of its transaction, the session's work included, and the spending would be read before the session's checks decided whether to call at all.
- **An `UPDATE … SET spent = spent + cost` alone:** it locks the same row, so it needs the same place in the order, and it reads no clock after its lock to time a crossing.
- **A spending row per workflow or per account:** FQ63's limit is one for the month, so every call would sum the rows to know whether the month stopped.
Consequences: part 2 builds the month's lock (migration 0037; `services/api/src/ai/budget.ts` `recordUsage`, `lockMonth`), tested on real connections (`tests/src/studio/ai-budget.test.ts`: two charges at once, with the month's row made by the first and with it there) and under a clock that turns the month between a charge's first reading and its reading after the lock. Part 3 builds the session's lock and lists its locks in its plan. Once approved, T24's first bullet names the guidance session after the account's app sessions, and the month's AI spending last. To undo: revert part 2's `recordUsage`, the only code that locks a month.
Links: ai §4.2, §15.3, §17; `docs/INVARIANTS.md` T1, T24, T69; ADR-042, ADR-057, ADR-058, ADR-059; FQ63, FQ98; `docs/plans/stage-2a-budget.md`.
Update 2026-12-19 (api lane, `api/st2a-contract-usage`): approved by the founder by decision card in the api thread (03:20 UTC, "Merge at 1307387"), with PR #215 (slice 2's part 2), which builds the month's lock (`services/api/src/ai/budget.ts`, migration 0037). T24's first bullet already names the guidance session and the month's AI spending (PR #215).

## ADR-062 · The catalog's reindex and its indexing jobs in T24's lock order · 2026-12-20 · approved
Context: T24 says competing writes take their locks in one order, and ADR-057 asks each slice that locks a new kind of row to ask first. Stage 2A's slice 3b part 2 (`api/st2a-retrieval`, migration 0040; `docs/plans/stage-2a-retrieval.md`) indexes the catalog by meaning (ADR-048; cat §11.2; ai §11.2) with two new kinds of row: `app.catalog_index_job`, one per current published version and model, and `app.catalog_reindex`, the one row that names the serving model and the reindex running, if any. Four writers lock them: a publication or an archive, whose trigger queues the entry's indexing in its own transaction (`app.queue_catalog_index`, after the version's change and its image's check, ADR-054); the worker's call (`services/api/src/catalog-index.ts` `embedCatalogVersion`); the worker's upkeep (`keepCatalogIndex`), which starts and ends a reindex, resumes suspended jobs and queues missing ones; and Studio's retry of a failed job (`services/api/src/studio-indexing.ts` `retryStudioIndexingJob`).
Decision:
- **The catalog's reindex, then its indexing jobs, come after the catalog image:** … catalog entry, catalog version, category, catalog image, catalog reindex, catalog search row, catalog index job, participation, finance rows, and the month's AI spending last of all (ADR-061). Several jobs in code-point order of their ids, as every kind's rows are.
- **The upkeep never waits for a command.** It takes the reindex row `FOR UPDATE`, reads the clock after it (T1: its instants are the pass's, and no decision hangs on them), then takes every row after it `SKIP LOCKED`: the jobs it makes stale, resumes or fails, and, before queueing a missing job, the entry's search row (`app.catalog_search`) `FOR SHARE`, at most a batch a pass, in code-point order. A publication or an archive deletes its entry's search row before its trigger takes the entry's jobs, so it waits for an upkeep's pass on that row, never the reverse, and a row a publication holds is left for the next pass. The one wait left is inside `app.queue_catalog_index`, which the upkeep shares with publications: for an older version's job a worker's write or Studio's retry holds, and neither waits for anything the upkeep holds.
- As built: a publication or an archive reads the reindex row without a lock and takes its entry's jobs when it stales or queues them, so a reindex started meanwhile reaches the version at the upkeep's next pass (every minute), whose jobs for another model it makes stale; the worker's call takes its job `FOR UPDATE` in one transaction, calls the provider with no transaction open (T24's last bullet), then takes the job again, writes the vector and charges the month last; Studio's retry takes the job alone. Each then writes its own `app.job` row, as every worker job does.
- **The vector's reference to its entry** takes the entry `FOR KEY SHARE` after the worker holds its job, as every foreign key does. No command takes a catalog entry harder than `FOR NO KEY UPDATE`, and no command deletes one or changes its id, so that share waits for no command and makes none wait (a test holds the entry harder, `FOR UPDATE`, to make the worker's write and a publication wait together, and both then finish, the worker first).
- `docs/INVARIANTS.md` T24's first bullet names the catalog reindex, the catalog search row (0016's, which a publication already writes there) and the catalog index job, pointing here, in part 2's PR, whose approval approves this.
Alternatives:
- **The jobs before the catalog entry,** taken by a publication first: it learns its entry's text and number only under the entry's and version's locks, and the trigger that queues them runs at the version's change.
- **The reindex row locked by every publication,** `FOR SHARE`: a publication would never queue for a model the upkeep had just left, but every publication would wait for an upkeep's pass, which stales and queues the whole catalog's jobs at a reindex's start.
- **No job rows, the worker reading the catalog for versions without a vector:** S02 / Indexation would have no failure, try count or retry to show (F25), and a version's indexing would leave no trace of its own.
Consequences: part 2 builds these locks, tested on real connections (`tests/src/catalog/indexing.test.ts`: a publication that makes a call stale while it runs, and one that begins while the worker writes, CAT-10) and with a reindex started, suspended, held by a failed job until Studio retries it, finished and dropped. Part 3 reads the vectors and locks nothing new. To undo: revert part 2's PR, whose migration, worker jobs and Studio retry are the only code that locks these rows.
Links: cat §11.2, §13.2; ai §11.2, §17; `docs/INVARIANTS.md` T1, T24, T64, T67; ADR-048, ADR-054, ADR-057, ADR-061; `db/migrations/0040_catalog_embeddings.sql`; `docs/plans/stage-2a-retrieval.md`.
Update 2026-12-20 (api lane, `api/st2a-semantic`): approved by the founder by decision card in the api thread (22:12 UTC, "Merge at 7d9f266"), with PR #235 (slice 3b's part 2, migration 0040), whose card named it. Part 3 locks nothing it names: it reads `app.catalog_reindex`, `app.catalog_search` and `app.catalog_embedding` without a lock.

## ADR-063 · A guided search embeds the buyer's cleaned words, and what it finds is the model's context · 2026-12-20 · proposed
Context: ai §6.2's retrieval sequence starts from a "confirmed query", its semantic candidates after the exact and lexical steps, and lets a query embedding be "reused for identical approved interpretation". `docs/plans/stage-2a-retrieval.md` section 4 read that as embedding the interpretation a guidance message produced and letting the entries near it fill the session's candidates. Built (Stage 2A slice 3b, part 3, `api/st2a-semantic`), that adds nothing: once the terms name a category, the session's matching (`services/api/src/intent-guidance.ts` `matching`) already lists every entry of that category, up to 200, so nearness could only reorder them; before a category is named there's no interpretation worth embedding. The founder chose on the api thread's decision card at 23:16 UTC on 2026-12-20, "Embed the cleaned words".
Decision:
- **The query is the buyer's words of a message, cleaned, before the language call:** contact details out as the language model reads them (`withoutContactDetails`), then every amount written in figures and what an amount spelled out leaves of it (`services/api/src/ai/query.ts` `queryText`), so no budget, said or tapped, and no phone number reaches the embedding model (T8, T68). Sizes, resolutions and model numbers stay. Words with nothing left embed nothing.
- **Only when it may run:** `ai_embeddings` available (`app.ai_available`, which also stops with the month) and the API's embedding model the catalog's serving one (`app.catalog_reindex`): otherwise, and on a failure, an invalid vector or a timeout of 5 seconds, the words' own matches alone (T69; ai §15.3). The call is made with no transaction open (T24, T55) and charged to the session's mode with the message's language call, last (ADR-061).
- **The vector is kept in 0039's `app.ai_cache`** under a key of the account, the session, the model and the text (`queryKey`), read for that account and session alone, 24 hours, deleted by `ai.purge` (T68): the same words again in the session embed nothing. A vector of a short text can be partly inverted, which is why it is never read across sessions.
- **What it finds is the model's context, never a candidate:** the current published entries within a cosine distance (0.75 on the fake, calibrated with the real model in slice 7c) join the language model's products after the session's candidates and the entries the words name, filling only the places they leave of ten (cat §13.3). The model may propose one; the server hears it as `inferred` whatever the model said, and its category too unless the words name it or the terms hold it (`asHeard`), so it filters nothing until the buyer confirms it (ai §5.2, §6.2's "requires confirmation", §15.1; T67). The session's candidates stay the exact and lexical steps' under the terms' filters; no score leaves the server; eligibility is T65's predicate alone.
Alternatives:
- **Embed the model's interpretation after the language call** (the plan as first written): no new entry for the buyer, as above, and a second provider call after the first, both inside the message's lease.
- **Embed the raw words:** a phone number or a budget written in the words would reach the embedding model (T8, T68).
- **Let the entries found fill the candidates directly:** an approximate match would be shown as what the buyer asked for (ai §15.1).
Consequences: part 3 builds it with no migration and no contract change (`services/api/src/intent-guidance.ts` `prepared`, `meantProducts`, `contextFor`, `asHeard`; `services/api/src/ai/query.ts`), tested in `tests/src/requests/guidance-messages.test.ts` ("the words' search by meaning") and by the privacy matrix, whose world turns `ai_embeddings` on and whose scanner reads every text embedded. `searchCatalog` keeps its three steps (FQ101). To undo: revert part 3's PR; nothing it keeps outlives the cache's 24 hours.
Links: ai §5.2, §6.2, §6.3, §15.1, §15.3, §17; cat §13.3; `docs/INVARIANTS.md` T8, T24, T55, T65, T67, T68, T69; ADR-048, ADR-061, ADR-062; FQ101; `docs/plans/stage-2a-retrieval.md`.
