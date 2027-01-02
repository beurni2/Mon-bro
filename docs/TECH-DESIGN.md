# Mon Bro technical design

Version 1.0 · 5 December 2026

This is how Mon Bro is built. It follows the build specification's architecture (spec §25 to §33) and the founder's answers of 2 December 2026: the spec's stack, Fly.io and Supabase in Paris, his brand files, three lanes, and Expo Go for previews (FQ1 to FQ5). Where this document chooses something the spec leaves open, the choice is an ADR in `docs/DECISIONS.md`. To change it, write a new ADR and wait for the founder's answer (`CLAUDE.md`, "Sources of truth").

## 1. Platform and stack

| Part | Choice | Decided in |
|---|---|---|
| The app | One Expo (React Native) app in TypeScript, strict, for buyers and for Espace Pro, on Android and iOS, with Expo Router. The SDK is pinned in Stage 0 to the one that the App Store's and Google Play's Expo Go both run. At the time of writing, the newest is SDK 58: React Native 0.88, Android 7 and later, iOS 16.4 and later | ADR-001, ADR-007 |
| Previews | Expo Go, on the founder's phones. CI publishes a branch as an EAS Update, and the founder opens it in Expo Go, signed in with the Expo account that owns the project. Since 12 May 2026 Expo Go loads only projects its user or their organization owns. The update holds code and synthetic fixtures only | ADR-007; FQ5 |
| Store builds | From Stage 5: `expo prebuild` on CI, an Android App Bundle and APK on Linux runners, an iOS archive on macOS runners, uploads with the App Store Connect API key, and Google Play's internal testing once the founder has a Play Console account (FQ24). Until Stage 5, iOS builds are only uploaded to App Store Connect, because the founder's TestFlight builds don't reach testers yet (FQ26) | ADR-007 |
| Web | Next.js (App Router), in two apps: `apps/site`, the public pages (W01, W03, W04), server-rendered so link previews work, with the legal and support pages; and `apps/studio`, Founder Studio (S01 to S14), for signed-in staff with a second factor | ADR-025 |
| API and worker | Node 26 (the LTS line), Fastify 5, TypeScript. Route schemas in TypeBox generate the OpenAPI 3.1 contract, committed in `packages/contracts/`, and the TypeScript types the app and the web apps use. One image, two Fly process groups: `app` (the API) and `worker` | ADR-005, ADR-024 |
| Data | Supabase Postgres in Paris (`eu-west-3`), through plain SQL with the `postgres` driver and numbered SQL migrations. The tables live in the `app` schema, owned by the API's role `monbro_app`. Supabase's own data API is off | ADR-003, ADR-012; T15 |
| Files | Supabase Storage. Private buckets for request attachments, verification documents and case evidence, read only through short-lived URLs the API issues after its authorization check. One public bucket for merchandising derivatives (product and branch photos), which the worker makes | ADR-010; T14 |
| Identity | The API's own. A phone number and a one-time code through an SMS adapter: the provider awaits the founder's approval (FQ11), and `dev` uses listed test numbers whose codes come from a secret. Sessions with rotating refresh tokens, bound to the app installation. A TOTP second factor for Studio staff | ADR-008; T21 |
| Payments | The partner adapter of spec §15. The `simulated` partner runs in `dev` and in tests; the real one comes once a partner is contracted (FQ21). Paid joins stay off everywhere else | ADR-009; T44 |
| Push | From Stage 5: FCM for Android and APNs for iOS, sent by the worker, with nothing private in a payload. Expo's push service isn't used. Both await the founder's approval (FQ12). Before Stage 5, the in-app history is the only channel | FQ12; T46 |
| Search | Postgres full-text search with `unaccent`, a French configuration, synonyms and catalog attributes, as spec §25 proposes for the pilot. Benchmark before adding anything else | ADR-023 |
| Time | Decisions use the database's clock, read through the time module after the locks; `dev` alone can offset it. Display uses Africa/Ouagadougou | ADR-011; T1 to T5 |
| Analytics | First-party events from server transitions (spec §39), with pseudonymous actors. No third-party analytics or crash SDK | ADR-022; FQ13 |
| Design | The founder's brand files (`design/reference/brand/`) and Claude Design's frames, through handoffs. Claude Code never designs, except that Founder Studio is built straight from the founder's redesign specification | ADR-006, ADR-066; T50 |

## 2. Building and seeing the app without a Mac

Cloud sessions run on Linux, without Xcode, a simulator or an Android emulator. What happens where (ADR-007, ADR-026):

| Where | What |
|---|---|
| The session | TypeScript, lint, and Jest (`jest-expo`, with the React Native Testing Library) for the app's logic and components. `npx expo export` for both platforms, as a bundling check. The Expo Go compatibility check (T61). The API's and web apps' tests, and Playwright screenshots of the web apps with the session's Chromium |
| The `app` workflow, on GitHub's Linux runners | `expo prebuild --platform android` and a Gradle build of the same code as a standalone APK. Android's emulator, hardware-accelerated on the runner. Maestro opens each inventory state in the Lab by deep link and takes a screenshot at 390 points, at 320 points and at 200% text. ImageMagick puts each screenshot beside its render or final frame. Everything goes to the `evidence` branch under `<branch>/<short-sha>/app/` |
| The `app-preview` workflow, run by hand on a branch | Publishes the branch as an EAS Update, and writes the Expo Go link and its QR code to the run's summary and to `<branch>/<short-sha>/app/expo-go.md` on `evidence`. Claude Code starts it through REST, or asks the founder to |
| The `app-ios` workflow, run by hand, on macOS runners | The same screenshots on an iPhone simulator, for slices with iOS-specific behaviour and at gates |
| The `app-release` workflow, run by hand | Android: a universal APK, signed with the debug key until Google Play's upload key exists, attached to the run; a signed App Bundle from Stage 5 (ADR-036, FQ24). iOS: an archive built and checked with no secret, then, when the run asks for an upload, signed and uploaded to App Store Connect with the API key on a fresh runner, only for a `prod` build and only from `main` (ADR-036). It then reads the build's processing state through App Store Connect's API until Apple has decided, and prints Apple's reason if Apple holds the build (FQ26). From Stage 5 it also sends to Google Play's internal testing (FQ24) and to TestFlight |
| The founder's phones | Each branch in Expo Go, now. From Stage 5, the store builds: push, links, the app's own icon and name, and speed on a 2 GB Android |

The Lab is a dev-only route in the app, present only in builds that point at `dev` or at the mock. It lists every inventory state, rendered from fixtures, and is how the screenshots are taken. Production builds leave it out, and `app-release` checks that.

Expo Go runs one SDK at a time, the newest. When Expo ships a new SDK and the stores' Expo Go moves to it, the app upgrades in its own PR before its preview stops opening (`docs/LIMITATIONS.md`).

## 3. Repository

A pnpm workspace. Check Expo's monorepo guide when Stage 0 sets it up: React Native may need pnpm's hoisted linker.

| Path | What lives there | Lane |
|---|---|---|
| `apps/mobile/` | The Expo app: `app/` (Expo Router's routes: the buyer's tabs and Espace Pro), `src/` (features, components, the API client, state, the Lab), `fixtures/`, `tests/`, `maestro/` | app |
| `apps/site/` | The public pages (W01, W03, W04), the legal and support pages, the share images, and from Stage 5 the files that link the app (`.well-known/`) | web |
| `apps/studio/` | Founder Studio (S01 to S14) | web |
| `services/api/` | The API (`src/server.ts`) and the worker (`src/worker.ts`): the modules, the authorization and time modules, the serializers, the adapters | api |
| `packages/domain/` | Pure TypeScript shared by every app: money and tier arithmetic, time windows, state machines, eligibility order, and French formatting of amounts and dates | api |
| `packages/contracts/` | `openapi.json`, generated and committed, and the generated types. Changed only in its own PR | api |
| `packages/design-tokens/` | The tokens, generated from `design/reference/brand/tokens/mon_bro.json`: TypeScript for the app, CSS variables for the web apps | the one session in Stage 0, then app |
| `db/` | `bootstrap.sql`, numbered migrations, synthetic seeds | api |
| `tests/` | Integration tests, the privacy matrix, the leak scanner, concurrency, the acceptance tests (A, P, F), load | api |
| `tools/ci/` | The scripts CI and the journal hook run, with their tests | CI-configuration PRs only (T58) |
| `tools/ops/`, `infra/` | The scripts the `ops` workflow runs; `fly.toml` files and Dockerfiles | api |
| `design/reference/` | `ux-v1/`, `brand/`, `claude-design/`, `components/`, `screens/`, `INVENTORY.md` | app, within ADR-021 |
| `docs/` | The sources, the rulebook, the journal (the hub `JOURNAL.md`, and `journal/` with each lane's file and its log entries, one file each: ADR-037) and the logs; `progress/` (each lane's short view, indexed by `PROGRESS.md`); `docs/reference/` (the founder's bundle as delivered), `docs/plans/`, `docs/design/`, `docs/spikes/`, `docs/policy/`, `docs/runbooks/` | shared, by `docs/MILESTONES.md`, "Lanes" |
| `.github/`, `.claude/`, `.yamllint.yaml`, `.gitattributes` | The workflows and the PR template; Claude Code's project settings; the YAML lint settings; how git merges the three logs (`merge=union`, ADR-037); a `.gitattributes` in any folder counts | CI-configuration PRs only |
| The `evidence` branch | An orphan branch, never merged: screenshots, contact sheets, Expo Go links, gate reports, test logs | the workflows and the lanes |

**The `evidence` branch** keeps only what each run touched, the full sets at gates, contact sheets as JPEG, and a monthly reset with the founder's yes, because every clone fetches it.

## 4. The app

- **Navigation (ux §01).** The buyer's four tabs, Accueil · Recherches · Bons plans · Moi, each keep their own stack, search text, filters and scroll. An object with its own URL, money history or several steps opens full screen; a bounded choice (zones, sort, size) opens a sheet. Android's Back and the visible Back close the same layer.
- **Espace Pro (spec §18; ux §01, §16).** A separate route group with its own tabs, Accueil · Demandes · Offres · Ventes · Boutique, entered from Moi (ADR-108 makes them four with its third merge, Accueil · Produits · Ventes · Boutique). Its header shows the business and the active branch. Changing mode keeps the other mode's place and takes its private data off the screen. Changing branch with a draft open asks "Garder le brouillon pour Pissy ?" and never submits for the old branch (T20).
- **Server state.** TanStack Query, with a persisted cache so a list stays readable offline with its last refresh (T52). Commands that touch money, stock or publication are never queued offline. Drafts and filters are saved on the phone and survive a restart.
- **The session** lives in `expo-secure-store`. Sign-out and account switch clear the cache and drafts that belong to the account.
- **Paying (spec §11; B17 to B19).** "Payer" opens the partner's authorization page in `expo-web-browser`; in `dev` that's the simulated partner's page, marked "Simulation — aucun argent réel". Coming back opens the same attempt and polls it with backoff. While an attempt is unresolved, no second "Payer" appears (T33).
- **Photos.** `expo-image-picker` and `expo-camera` for a request's reference photo, resized on the phone, uploaded to the signed upload URL, and stripped of metadata by the server (T14). `expo-image` shows thumbnails first and full photos on demand.
- **Formatting** comes from `packages/domain` (T48), shared with the web apps: amounts with narrow no-break spaces, dates in Africa/Ouagadougou, screen-reader labels for amounts.
- **Type and colour.** Source Sans 3, bundled through `expo-font` (SIL Open Font License), with tabular figures for amounts. The tokens come from `packages/design-tokens`. Light only (FQ18).
- **Accessibility (T51).** Roles and labels on every control, 48-point targets, text up to 200%, focus returned to what opened a sheet, and reduced motion read from the system.
- **Expo Go (T61).** Until Stage 5, only modules Expo Go contains. `apps/mobile/expo-go.json` lists the packages with native code the app uses; a check fails if `package.json` adds one that isn't in Expo Go's list for the pinned SDK.

## 5. The web apps

- **`apps/site`, the public pages (spec §21; ux §21; W01, W03, W04).**
    - Mobile-first pages on stable opaque public ids: `/plan-d-offre/<id>`, `/plan-d-achat/<id>` and `/boutique/<id>`.
    - Server-rendered, with Open Graph tags and a share image made on the server from the brand's templates (`design/reference/brand/templates/`). The share image carries its snapshot time, and the page fetches the live state.
    - No writes: "Continuer dans Mon Bro" opens the app, and from Stage 5 the store link when the app isn't installed.
    - No third-party scripts, a strict content security policy, WCAG 2.2 AA and a low-data first view.
    - The legal and support pages take counsel's texts (FQ22). The app-linking files under `.well-known/` come in Stage 5.
- **`apps/studio`, Founder Studio (spec §19, §24; ux §19, §20; studio; S01 to S14).**
    - Staff sign in with their phone code and a TOTP second factor.
    - Every queue works as one path: list → record → evidence → reasoned action → result. Laid out as the founder's redesign specification says (studio §4; ADR-066): a menu from 768 points, narrower under 1024, and a drawer below; the list and the record are pages of their own, the record's actions beside it from 1024 points and after it on narrower screens.
    - Keyboard-only workflows; masked references that can be copied; a review screen before every consequential action, stating who and what changes.
    - It calls the API's `/v1/studio/` routes with the staff session, on its own host, kept out of search engines.
- **Both** use the tokens as CSS variables and a self-hosted Source Sans 3, and are tested with Playwright, including axe's accessibility checks.

## 6. The API and the worker

- **Contract (spec §28 to §30).** `/v1`. Each route's TypeBox schema generates `packages/contracts/openapi.json`, and CI fails if the committed file differs.
    - Errors carry a stable code, the parameter where it helps, the request id and a safe French message: 401, 403, 404 (privacy-preserving, T7), 409, 422 and 429.
    - Cursor pagination has a stable tiebreak, and time-sensitive reads return `server_time`.
- **Modules** (spec §25):
    - identity and roles, geography, the catalog;
    - requests, offers and threads, retail quotes and price inquiries;
    - buying plans, Plans d'offre, stock, reservations and fulfilment;
    - payment attempts and the provider inbox, the journal, refunds, settlement and reconciliation;
    - notifications, support cases, Studio and the public reads.
- **The authorization module** (`services/api/src/authz/`) answers "may this actor do this to this object, in this state", and owns the serializers, one per audience, each with its field whitelist (T6, T9). Routes, jobs, matching, notifications, public pages and share images all go through it.
- **The time module** reads `clock_timestamp()` after the locks, plus the `dev` offset (T1, T5). One reading leaves the offset out: real time, for the Studio authenticator's codes only, which follow real time (ADR-039).
- **Commands** follow T54's order. Idempotency receipts live in `idempotency_record`, for as long as T54 says; editable objects carry a version for `If-Match`.
- **No question to the database waits for ever** (`services/api/src/db/connection.ts`). Each process has its own number of connections, and each transaction of the API and of the worker says how long a statement, a wait for a lock and a silence may last. A request of the API stopped so answers 503, and a command's key makes it safe to send again (T54). `Deps.sql` opens transactions and nothing else, so only a process's first questions, as it starts, and the `ops` scripts have the driver's own limit alone. The health check has a connection no request can take, and a migration that finds its table in use gives way and tries again (`docs/plans/stage-4-database-limits.md`).
- **The outbox and jobs** (spec §31). Events commit with their business change. Jobs are claimed with leases (`FOR UPDATE SKIP LOCKED`), retried with backoff and jitter, and dead-lettered with an error in the log; one that gave up, an evaluation of the models apart, tries again a day later. An hourly job deletes what was kept only to serve a moment: the codes sent by SMS and their counters, the answers kept with commands' keys (T54), and the number an ended staff invitation names (`services/api/src/records-sweep.ts`, FQ151). Studio tells an administrator what is half an hour late (« Travail automatique »), and `GET /v1/health/work` says only whether anything is (`services/api/src/late-work.ts`, `docs/plans/stage-6-service-page.md`). Consumers record the ids they processed in the same transaction (T55).
- **The provider inbox** (spec §15). Each callback is authenticated, stored once under a unique key, and acknowledged after it's durable. A worker then validates it and applies the transition (T56).
- **Adapters:**
    - `sms`: `dev` test numbers until a provider is approved (FQ11);
    - `partner`: the simulated partner, then the contracted one (FQ21);
    - `push`: FCM and APNs, from Stage 5 (FQ12);
    - `storage`: signed upload URLs and short-lived read URLs;
    - `ai`: the language, embedding and cloud speech roles, the fake in every test and for the app's own traffic, Cloudflare Workers AI (`workers-ai.ts`) for `dev`'s evaluation alone, its synthetic cases read against `dev`'s published catalog and its machine-made recordings, until counsel's review (FQ59, FQ93, FQ103, FQ22).
- **The simulated partner** (ADR-009) lives in `dev` and in tests only. It implements every adapter operation of spec §15: create and look up a collection, request and look up a refund, instruct and look up a settlement, import a statement, ingest an event. Scripted outcomes cover F01 to F16:
    - success, decline and an unknown status;
    - a success after the hold expired, duplicate and out-of-order events, timeouts;
    - partial refunds, and a statement with a mismatch.

    `ops` scripts and test fixtures pick the outcome. Its page and everything it produces are labelled as a simulation.
- **The AI module** (ADR-047; Stage 2A): the orchestrator, sessions and messages with versions and reserved message ids, mode-bound routes, validation against the mode's allowlist and the category schema with one controlled repair (T67), prompt and schema versions, a cache scoped to the user and the session, usage and cost telemetry, limits on input length, audio duration and concurrent jobs per person (ai §16.2), an audit of policy rejects and of every change to models, prompts and switches, and the error codes of ai §13.1 (`AI_UNAVAILABLE`, `AI_INVALID_RESPONSE`, `SESSION_EXPIRED`, `SESSION_VERSION_CONFLICT`, `INVALID_MODE_ACTION`, `NO_MATCHES`, `AUDIO_UNCLEAR`, `AUDIO_TOO_LONG`, `RATE_LIMITED`), mapped to the contract's error shape with a safe French message that reveals no hidden record. One provider adapter per role (language, embedding, cloud speech), each with a fake that every test uses; the live provider is called from the API alone, on `dev` with synthetic data until counsel's review (FQ59, FQ22), with server-side credentials (T68).
- **The catalog's jobs** (ADR-044 to ADR-048): embedding indexing through the outbox, which checks the version and searchable hash before it commits (cat §11.2); catalog image derivatives (ADR-046); audio cleanup after transcription and within 24 hours after a failure (T70).
- **Media.** An upload lands in a pending object. The worker checks its type and size, strips its metadata and makes the derivatives. A merchandising photo's derivatives go to the public bucket; everything else stays private. An account sends 60 files in ten minutes, 20 of them waiting for their file at most (`roomForUpload`), and the worker opens one file at a time, beside its other work (docs/plans/stage-6-upload-turns.md).
- **Rate limits** on sign-in codes and resends, pickup-code attempts, price inquiries and thread messages; and ten requests a day for each person, ten open at once (FQ173); and on places taken in a Plan d'offre and not paid, with the quotes that lead to them (FQ174).

## 7. Data and contract notes

- **Shape (spec §26, §27).**
    - Opaque primary keys, foreign keys, `timestamptz` in UTC, version counters and indexed states.
    - Money is `bigint` francs with its currency (T38).
    - Accepted terms, labels and addresses are snapshots, separate from editable records, with archived lookup rows (T59).
- **Constraints the database enforces:**
    - unique buyer and zone; one active zone per branch;
    - one current quote per branch and variant;
    - one active membership per buyer and plan; member zones inside the plan's zones;
    - one eligible seat per buyer and campaign, for up to as many units as its shop allows (ADR-095);
    - one threshold per edition;
    - a unique provider transaction id per account and environment;
    - at most one committed close per campaign;
    - one review per completed purchase;
    - non-negative free and pool stock;
    - balanced journal postings per currency;
    - one active payout instruction per payable amount.
- **Lock order:** campaign, branch stock and pool, participation, finance rows (T24).
- **Ids.** Public pages use a separate opaque `public_id`. Buying plans and merchant plans have distinct ids, and a row of its own links a proposal to its demand (spec §29; ADR-111).
- **Catalog v2** (ADR-044): versioned category schemas, aliases, shop types and their categories, versions of a variant's searchable content and image, approved catalog media with rights, branch registrations (branch, variant, condition; active; availability; confirmed at; unique per branch, variant and condition), and submissions extending `app.catalog_proposal`. The eligibility predicate is one SQL function (ADR-045). Catalog embeddings: 768-dimension `vector` columns (Supabase's extension), unique per model and searchable hash, current version only (ADR-048).
- **The AI tables** (ai §14; Stage 2A): sessions, messages, the interpretation cache, prompt versions, usage events, catalog and plan embeddings, quality events. Retention: audio deleted after processing and within 24 hours after a failure; transcripts and sessions only for their draft's or request's life (FQ60); usage events keep sanitized measures, never raw input.
- **Indexes** (spec §26): branch, category and state; request and revision; buyer and recent; zone and active branch; variant and `confirmed_at`.
- **Error codes** are listed in the contract: for example `QUOTE_EXPIRED`, `OFFER_STALE`, `REVISION_CONFLICT`, `STOCK_CONFLICT`, `CAMPAIGN_FULL`, `CUTOFF_PASSED`, `ATTEMPT_UNRESOLVED`, `ZONE_NOT_ACCEPTED`, `IDEMPOTENCY_MISMATCH`.

## 8. Environments and deployment

| Environment | Supabase | Fly (Paris, `cdg`) | Who uses it |
|---|---|---|---|
| `dev` | `monbro-dev`, in Paris (`eu-west-3`) | `monbro-api-dev`, with the process groups `app` and `worker`; `monbro-site-dev`; `monbro-studio-dev` | Claude Code and the founder's previews until Gate D. Synthetic data only, apart from the founder's own test accounts (ADR-016). The dev clock, the `dev` SMS test numbers and the simulated partner exist only here |
| `prod` | `monbro-prod`, in Paris | `monbro-api`, `monbro-site`, `monbro-studio` | The pilot. Created at Gate D, after counsel's review (FQ22) |

- **Supabase** on the Pro plan, because a free project pauses after about a week without activity.
- **Hosts.** Fly's own `*.fly.dev` hosts until the founder's domain exists (FQ15). The domain is needed before Stage 5's app links.
- **Staging** waits until the public launch (ADR-004). The restore drill runs on a temporary Supabase project.
- **Deploys.** `deploy-dev` runs on a push to `main`, once that commit's `ci` has passed: the migrations, then the API, then Studio, the site and the Supabase probe side by side (ADR-074). When the next PR may merge is in `docs/MILESTONES.md`, "Lanes". `deploy-prod` is run by hand, at the founder's request, after a gate.
- **Recovery** (spec §33). The targets are RPO 15 minutes and RTO 4 hours, with a restore drill passed before live money. Supabase's daily backups alone don't meet a 15-minute RPO: point-in-time recovery is an add-on, decided before Gate D (`docs/LIMITATIONS.md`). Neither holds the files of the two buckets nor the keys kept in Fly alone, and a daily backup leaves out the passwords of the roles we made (`monbro_app`, set by `db/bootstrap.sql`). So the drill restores the files with the database (spec §33) and sets that password again, and we write down what losing a key would cost and who holds its copy.
- **Feature switches** (spec §33) by zone, branch, feature, network and payment model, held in the database and changed only through Studio (S14), with a reason and an audit event. Paid joins are a switch that stays off outside `dev` (T44).

## 9. Testing

| Layer | Tools | What must be covered |
|---|---|---|
| Domain | Vitest and fast-check, pure | Tier pricing (F07's table), deposit and prepayment arithmetic (F09, F12), recovery caps; the 24-hour window and the half-open windows; the eligibility order of spec §5; the state machines; amount and date formatting; the copy lint |
| Integration | Vitest against Postgres, with the time module's fake clock, connected as `monbro_app` (ADR-012, ADR-020) | Every command, and A01 to A14, P01 to P07 and F01 to F16. The races that break a promise: the last unit (A08), the last seat (F02), two devices of one buyer (F01), duplicate and out-of-order events (F04), a late success (F05), a cancellation at the cutoff (F06), a replayed close (F11), a refund timeout (F16) |
| Privacy matrix | A table-driven test generated from the OpenAPI paths: every route × every role × every state | Identical not-found for every unauthorized case (T7). A route with no row fails the build. Its axes are listed below this table |
| Leak scanner | Runs over every answer the matrix produces, every notification payload, every public page and share image, the logs and analytics events of the run, and, from Stage 2A, every prompt the fake AI adapter receives (T68) | No field outside the audience's whitelist; none of the sentinels the fixtures plant (a budget, a phone number, a pickup code, a document reference, a provider payload, a member's name) where they don't belong (T8 to T13) |
| Supabase probe | `tools/ops/supabase-probe`, after each deploy and by `ops` on request | Every REST, GraphQL and Storage call with the public key is refused or empty, and the data API's setting is off (T15). Tadayo's probe is the model (ADR-018) |
| Worker | Duplicate, late and poisoned events; stopped workers | No duplicate notification or instruction; access never waits for a job (T55) |
| App | Jest with `jest-expo` and the React Native Testing Library | Home's order (T53), consent cleared by a changed quote, the offline rules, drafts, formatting, accessibility labels |
| App screens | Maestro on the `app` workflow's emulator | Every inventory state a slice builds, at 390 points, 320 points and 200% text, with the fixtures and their stress cases (a long branch name, a zero amount, a single result, a sparse zone) |
| Web | Playwright and axe | Studio's queues and records, keyboard-only; the public pages at 390 and 1280 points; WCAG 2.2 AA |
| Device | The founder, with a checklist in each gate report | The flows in Expo Go; speed on a 2 GB Android (spike SP2); TalkBack and VoiceOver; after Stage 5, push and links |
| Load | k6 against `dev`, before Gate D | Browsing at the spec's target under representative data |

The privacy matrix's axes:
- **Roles:**
    - a guest;
    - the buyer who owns the object; another buyer;
    - a buying plan's creator, a member, a non-member;
    - a seller at an eligible branch; a seller at a competing branch;
    - a cashier at the branch; a cashier at another branch;
    - a manager, an owner, finance staff;
    - staff whose grant was revoked; a suspended branch's staff;
    - Studio support, Studio finance, Studio admin.
- **States:**
    - a request: draft, active, revised, reserved, fulfilled, expired, closed;
    - an offer: current, stale, expired, declined;
    - a quote: fresh, exactly 24 hours old, unavailable;
    - a reservation: held, expired, redeemed, disputed;
    - a campaign: draft, open, full, closing, successful, failed, cancelled;
    - a participation: held, confirmed, cancelled, refund pending, refunded;
    - a buying plan: open, closed, restricted;
    - a branch: active, suspended; a zone: active, archived.

The catalog and AI roles and states (ADR-045; Stage 2's catalog slices, then Stage 2A):
- **Roles,** each denied on list, detail, attachments, thread, notification payload and offer: `seller.category_only`, `seller.registration_pending`, `seller.registration_paused`, `seller.unavailable`, `seller.attribute_unknown`, `seller.wrong_condition`, `seller.wrong_zone`, `seller.version_ineligible` (a registration on an archived or merged catalog version), `seller.merchant_unapproved`, `seller.eligibility_lost` (notified, then a registration, zone or status changed), `seller.plan_participants_ineligible` (a zone matched only by committed or withdrawn participants). One exception, for a request its buyer sent to a category's shops (ADR-094): `seller.attribute_unknown` has a product of that category, so it reads that request; the others are denied it as any other.
- **Roles allowed in part:** `seller.stock_unknown` sees the request and is refused at the offer until it confirms stock; `seller.offer_holder_lost_eligibility` keeps the revision its offer answered and its thread, and nothing later.
- **AI sessions:** the owner; another buyer; a seller; the same buyer on another feature's route (T66); Studio support, finance and admin. Only the owner, on the session's own feature, reads or writes it.
- **Submissions:** the submitter; another merchant (denied, also when its submission is grouped as a duplicate); Studio.
- **Studio's catalog and AI changes** (publishing, merging, archiving, revoking an image, models, prompts, switches, budgets): Studio admin only, until S14 grants a narrower permission (cat §13.1; ai §16.2).
- **States:** a registration: active, paused, unavailable, removed; a submission: draft, pending, needs information, approved, merged, rejected, withdrawn; a catalog entry: draft, review, published, archived; an AI session: each state of ai §4.1.

The catalog and AI tests:
- **CAT-01 to CAT-11** (cat §15.1) and ai §18.2's regression suite, each where its stage builds it, with the fake provider.
- **The evaluation harness** (ai §18.1; FQ62), run by hand and in Stage 8's release gate, never in `ci` against the live provider.

Each acceptance test (A01 to A14, P01 to P07, F01 to F16, CAT-01 to CAT-11), each AI requirement (AI-01 to AI-08) and each prototype scenario (UX01 to UX13) has a row in the journal's audit map, naming the test or check that proves it.

## 10. CI

Workflows (GitHub Actions), one file each in `.github/workflows/`:

| Workflow | When it runs | What it does |
|---|---|---|
| `ci` (required) | Every push to every branch except `evidence`. No `pull_request` trigger | See below |
| `app` | Pushes, except to `evidence`, that change `apps/mobile/**`, `packages/design-tokens/**`, `packages/domain/**`, the workspace's root files (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.nvmrc`) or its own file and scripts, and by hand. Every run shoots every state. Not a required check (ADR-034, ADR-075) | Section 2: one Android build (a failed download tried once more, with time left, with Maven Central read from Google's copy, ADR-034), then six emulators side by side, two for each display, each with half of the Lab's states, Maestro's screenshots, the contact sheets, the push to `evidence`; if one emulator fails, nothing is pushed. On a branch without the app, a first job skips the rest while neither `main` nor the branch has ever had it, and fails once either has (T58) |
| `app-preview` | By hand, on a branch | The EAS Update for that branch, and its Expo Go link (section 2) |
| `app-ios` | By hand | iPhone simulator screenshots |
| `app-release` | By hand: a dry run on any branch; an upload only from `main`, in the environment `release`, whose required reviewer is the founder (ADR-036) | Section 2. Checks that a production build holds no Lab and no fixtures, and that a `dev` build does |
| `web` | Pushes, except to `evidence`, that change `apps/site/**`, `apps/studio/**`, `packages/**`, the workspace's root files (`package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `.nvmrc`) or its own file and scripts, and by hand for both apps. Not a required check (ADR-032) | The smoke tests of each web app the branch touched since it left `main` (on `main`, the push; both apps for a shared path), whose Playwright screenshots show each state at 390, 320 and 1280 points and at 390 with 200% text, unless its test names fewer; one contact sheet per app and width, cut into pages when it's too tall. A first job picks the apps; each part of their tests then runs in a job of its own, side by side, as in `ci` (ADR-074; `PARTS`, `tools/ci/ci_steps.py`); another makes the sheets, only if every part came, together they ran each test once and no two took a picture of the same name. These read only; the last job, the only one that may write, checks the pictures and the sheets and pushes them with a README to `evidence` under `<branch>/<short-sha>/web/` (`tools/ci/web_evidence.py`). On a failure, nothing reaches `evidence` |
| `deploy-dev` | On a push to `main` | Section 8 |
| `deploy-prod` | By hand | The same for `prod`, after the founder asks |
| `ops` | By hand, with inputs, against `dev` (and `prod` for the probe, after the founder asks) | Migrate; seed the fixtures; the dev clock; the simulated partner's outcomes, its made-up payments and a plan's sample buyers (each such run on the founder's own yes); the Supabase probe; the restore drill. Claude Code starts it through REST if its token may; otherwise the founder starts it from the Actions tab |
| `ai-eval` | By hand, from `main`, with a run's id to go on with that one; its file comes in slice 7b's CI-configuration PR | `ops ai-eval` (`docs/plans/stage-2a-evaluation.md` section 8): asks `dev`'s worker to read the AI evaluation's cases, waits an hour at most, and puts the report on `evidence` under `gates/gate-b/ai/`. Apart from `ops`'s group, where every deploy would wait with it |
| `watch` | Each time a `ci` run ends, on any branch, always with `main`'s file; every half hour too, when GitHub's timer starts it, which can be hours late (`docs/LIMITATIONS.md`, 2026-12-28); by hand, with a box that opens a trial issue | Asks `dev`'s `GET /v1/health/work` whether anything Mon Bro does by itself is late. When something is, or when the server doesn't answer as it should, tells the founder by one issue, which GitHub e-mails to them, and closes it once all is well. The issue is public, so it never says what waits, for whom or since when (FQ152, `tools/ci/watch_steps.py`) |
| `load` | By hand | k6 against `dev` |

**What `ci` runs.** On Linux, in fourteen jobs side by side (ADR-074):
- `node`: lint, typecheck and formatting across the workspace, the copy lint over every string file, the contract's generation with a check that nothing changed, every package's unit tests, and the dependencies' audit;
- `mobile`: the app's Jest tests, `expo export` for both platforms, and the Expo Go check (T61);
- `web`: both web apps' builds, the API's image, built from `infra/api/Dockerfile` and checked by running it (`services/api`'s `build` script, `scripts/image.ts`; ADR-024, `docs/plans/stage-0.md` slice 8a), and the site's Playwright smoke tests;
- `studio-1` to `studio-4`: Studio's Playwright smoke tests, in four parts;
- `database-1` to `database-4`: the integration tests, in four parts, their files dealt out longest first so that the parts take as long as each other (`tests/src/parts.ts`);
- `privacy`: the privacy matrix and the leak scanner;
- `tools`: every `tools/ci/*_test.py`, the journal tools' among them;
- `guards`: the guards and the ratchet, below, with a full checkout (`fetch-depth: 0`), so that they can compare with `origin/main`.

Each `database` job and `privacy` has its own Postgres service, at Supabase's major version with pgvector at the version `dev`'s project offers (`tools/ci/toolchain.py`, ADR-048), bootstrapped as a role made like Supabase's `postgres` (ADR-020).

**Every test file runs** (`TESTS`, `tools/ci/ci_steps.py`): `unit`, `privacy` and `app` compare what their runner says it ran with the test files in git, and the parts below compare their list with them. A step fails on a test file that wasn't run or that no step runs, and on a skipped test.

**A step in parts** (`PARTS`, `tools/ci/ci_steps.py`): each part tells the last job which tests it ran and which there are, and that job passes only if the parts together ran each one once. A part fails on a skipped test, and on a package with such tests that `PARTS` doesn't name. To add a part, raise its number there and add its job to `ci.yml`, in a CI-configuration PR.

**Three guards and the ratchet** (`ci_steps.py ratchet`: no target on `main` goes missing from the branch), all in the `guards` job and all skipped on `main` itself; guards 1 and 2 and the ratchet compare the branch with `main`.
- **Guard 1:** a branch that changes `.yamllint.yaml`, any `.gitattributes`, `.github/`, `.claude/` or `tools/ci/` changes nothing else, except the logs `docs/DECISIONS.md`, `docs/LIMITATIONS.md` and the journal (`docs/JOURNAL.md`, and its Markdown files under `docs/journal/`, ADR-037) (T58).
- **Guard 2:** the journal check, `python3 tools/ci/journal_check.py --branch`.
- **Guard 3:** `python3 tools/ci/log_numbers.py`: no ADR heading, FQ entry or limitation (its Limit cell) written twice in `docs/DECISIONS.md`, `docs/QUESTIONS.md` and `docs/LIMITATIONS.md`, and no field line twice in one ADR or FQ entry, which their `merge=union` would otherwise keep silently (ADR-037). A line inside an item's text kept twice still passes, so reading `git diff HEAD^1` of the logs after merging `main` stays the rule (`docs/GITHUB.md`). On `main` and on every branch, the `tools` job's `tools/ci/log_numbers_test.py` (`test_the_repository_s_logs_pass`) reads the real logs too.

The final `ci` job has `if: always()` and `needs:` on every other job, and fails unless every result is `success` and the parts add up.

Rules for every workflow:
- least-privilege `permissions`;
- third-party actions pinned to commit SHAs;
- secrets only in workflows run by hand or by a push to `main`, never in `ci`, `app` or `web`. A repository secret reaches a workflow on any branch that names it, so each group of keys is a secret of a GitHub environment: `dev`, `preview` (the Expo token), `release` (the App Store Connect and Play keys) and `prod`, whose only deployment branch is `main`;
- never print a secret;
- keep workflow files thin, with the logic in `tools/ci/`, where it is tested and guarded (T58).

## 11. Accounts, services and secrets

The founder creates these, and adds the keys when you ask, naming exactly which secret and where:

| Service | Used for | Where the keys live |
|---|---|---|
| Expo (a free account; the founder's) | Owns the project; hosts the EAS Updates that Expo Go opens; the founder signs in to Expo Go with it | `EXPO_TOKEN` in the `preview` environment |
| Apple Developer Program and App Store Connect (the founder has them) | The bundle id (FQ16) and the app record "Mon Bro"; uploads from Stage 0; TestFlight once the founder's builds reach testers (FQ26); the APNs key in Stage 5 | `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8` in the `release` environment; the APNs key in Fly secrets |
| Google Play Console (FQ24, by Stage 5) | Internal testing | A service account's key in the `release` environment |
| Firebase (Stage 5, FQ12) | FCM, for Android push | Its service account in Fly secrets |
| Supabase (Pro) | `monbro-dev`, later `monbro-prod`, in Paris: Postgres and Storage | In each GitHub environment, the session pooler's URL as `postgres` and `monbro_app`'s password, from which `ops` builds the API's URL and stages it in Fly secrets (ADR-035); the access token only where jobs on `main` get it. In `dev`'s environment, a secret key for Storage (`SUPABASE_SECRET_KEY`), given only to the `ops` scripts `storage`, which stages it in the API's Fly secrets, and `supabase-probe` (ADR-038; `prod`'s is decided when it is made) |
| Fly.io | The API and worker, the site and Studio | A deploy token per app in each GitHub environment, and an organization token only until `ops` has made the apps (ADR-035) |
| An SMS provider (FQ11) | Sign-in codes to real phones | Fly secrets |
| The payment partner (FQ21) | Real money, once contracted | `prod`'s Fly secrets only |
| A domain (FQ15) | The public pages, app links, and the API and Studio hosts | Its registrar's DNS |

**Third parties and what they see** (T63):
- **Approved by choosing the stack:**
    - Supabase: all of the data, under its data processing terms;
    - Fly.io: the running services;
    - Expo: the preview bundles, with code and synthetic fixtures only;
    - Apple and Google: the store builds;
    - GitHub: the code and the evidence.
- **Waiting for the founder's approval:**
    - an SMS provider (FQ11);
    - FCM and APNs (FQ12);
    - any crash reporting (FQ13);
    - the AI provider, Cloudflare Workers AI, the specs' candidate (FQ59). It would see buyers' and merchants' query text and short recordings, with phone numbers and contact details removed, never identities, payments or documents, and a budget only in its buyer's own session (T8, T68). Approved by the founder on 11 December 2026 for `dev` with synthetic text and recordings only, and no real person's text or voice before counsel's review (FQ22); on 22 December 2026 the founder also let `dev`'s evaluation send the published catalog, whoever typed it (FQ103); `prod` needs its own yes (FQ59). Its secrets, an account id and a token limited to Workers AI, go in Fly's secrets under the names Stage 2A's plan gives. Its hosts: `api.cloudflare.com`, and `developers.cloudflare.com` for the documentation, added to the cloud environment's allowed hosts on 11 December 2026.

**The Claude Code cloud environment.** The founder sets up a Mon Bro environment once, from his guide:
- the Claude GitHub App installed on `beurni2/Mon-bro`;
- custom network access: the default package-manager list, plus the hosts below;
- no setup script. The session's image has PostgreSQL, ImageMagick, Chromium with Playwright, and Docker, but not Node 26: install Node 26 with nvm, and pnpm.

The hosts to allow, beyond the default list, exactly as the founder's guide lists them:
- Supabase: `supabase.com`, `*.supabase.co`, `api.supabase.com`;
- Fly: `fly.io`, `*.fly.io`, `*.fly.dev`;
- Expo: `expo.dev`, `*.expo.dev`, `exp.host`;
- Docker Hub: `registry-1.docker.io`, `auth.docker.io`, `production.cloudflare.docker.com`;
- the documentation you check: `nodejs.org` (also where nvm downloads Node), `nextjs.org`, `fastify.dev`, `reactnative.dev`, `developer.apple.com`, `developer.android.com`, `docs.github.com` (Expo's is under `*.expo.dev`).

A host that isn't listed is refused. Name it to the founder, who adds it to the environment.

What cloud sessions can and can't do is in `CLAUDE.md`, "Environment", and in `docs/LIMITATIONS.md`, whose first rows Tadayo's and Yuvli's sessions found; confirm each one here.

## 12. Performance budgets

The spec's targets (spec §33). They are engineering objectives to measure, on a 2 GB Android fixture, a representative iPhone and a throttled network, keeping the partner's time apart from Mon Bro's own:

| Measure | Target | How it's measured |
|---|---|---|
| First useful Home | 3 seconds at p75 on a 2 GB Android at 1.5 Mbps with 250 ms round trips; the first viewport's public data and thumbnails 250 KB or less, compressed | Spike SP2, then the gate checks on a real phone |
| Browse API | p95 600 ms of server processing, at pilot load with a representative catalog | Fly metrics and the `load` workflow |
| A payment's status | 10 seconds at p95 from a verified callback to the buyer's updated view, while online | Server timing |
| Critical workflows | An alert for any negative stock, imbalance, double redemption, excess return or payout against a disputed amount, with the affected records quarantined | The worker's checks and the incident dashboard |
| Recovery | RPO 15 minutes, RTO 4 hours, and a restore drill passed before live money | The drill (section 8) |
| AI guidance (ai §17.1, proposed) | A clarification under 150 ms and a cached interpretation under 300 ms; a fresh interpretation under 3 s and retrieval under 1 s at p95; a short cloud transcription after upload under 5 s at p95; the first text guidance under 5 s at p95; catalog indexing within 60 s of approval at p95 | Server timing, on affordable Androids and local networks, from Stage 2A |

## 13. Security checklist for every feature

- **Who can call this?** The authorization module decides, from the session, the grant and the branch (T6, T20). Does it touch Supabase directly? Only the client's own upload may, at the signed URL the API issued (T15).
- **Does the unauthorized case** return the same not-found as a missing object (T7)?
- **Can a retry, a double tap or a second device** duplicate a record, a charge instruction, a refund, a stock move or a count (T30, T33, T41, T54)?
- **Can two writes race?** The last unit, the last seat, a cancellation against the close, a refund against a refund, a payout against a dispute, two edits of one request (T24, T26, T36).
- **Does anything private leak** (a budget, a phone number, a code, a document, a member list, a zone choice, another shop's offer) through a serializer, a match, a notification, a public page, a share image, a cache, a log or an analytics event (T8 to T13)?
- **Does it touch time?** The 24-hour window, a hold, a cutoff, the close: the server's clock after the locks (T1 to T3).
- **Does it touch money?** Integers, confirmation only on partner evidence, a balanced journal, refunds reserved before they're sent, settlement blocked by disputes (T34, T38 to T43). Paid joins off outside `dev` (T44).
- **Does it touch stock?** Only through the ledger, in the lock order, never negative (T22 to T24).
- **Does it decode bytes or fetch a URL?** Images are checked and stripped, with size limits, and nothing malformed is distributed (T14).
- **Does it need a third party?** Not without the founder's approval (T63).
- **Does it touch demand?** Only the eligibility predicate decides which branch sees it, at every read and write (T65).
- **Does it touch AI?** The mode bound by the server; output validated and rendered from templates, never as model text, and every id it names inside the actor's authorized set; no mutation from an AI route; no phone, payment detail, document, competing offer or other person's data in the prompt, contact details removed first; descriptions, transcripts and catalog text treated as untrusted (prompt injection); retrieval scoped to the feature and the authorized records; nothing raw in logs (T66 to T68).
- **Does it record audio?** Consent first, the length limit (30 seconds, FQ60), private storage, deleted after processing (T70).
- **Does it publish an image?** Studio-approved, rights recorded, metadata stripped, classified exact or representative, and labelled when it's representative (T71).
