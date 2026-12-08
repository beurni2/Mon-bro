# Stage 0 plan: foundations and spikes → Gate 0

Written on 6 December 2026 by the api thread, as the one session (PR #2). The goal, the build list, the spikes and Gate 0's evidence are in `docs/MILESTONES.md`, Stage 0. This plan sets the order, the branches, the risks, the environment checks and everything needed from the founder.

**Who edits this file** (`docs/MILESTONES.md`, "Lanes"): each thread edits only its own slices' rows, and the thread that runs a spike only that spike's row. The api thread keeps the rest. The other threads ask for changes under "Needs from the other lanes" in `docs/PROGRESS.md`.

## 1. Pins, as read on 6 December 2026

| What | Pin | Where it's read | Notes |
|---|---|---|---|
| Node | 26 (26.14.0 in the session) | `nvm install 26` | `.nvmrc` and `engines` in slice 3; CI uses the same major |
| pnpm | 12.26.0 | corepack | `packageManager` in the root `package.json`, slice 3 |
| Expo SDK | **58** (slice 3) | The founder's App Store Expo Go: 58.0.8, on 6 December 2026. Google Play's listing can't be read from the session (`docs/LIMITATIONS.md`); expo.dev/go lists SDK 58 only, for Android and iOS | The App Store's version decides, as this row said it would. Pinned in the Expo project's `package.json` when it arrives (slice 7's check branch, then slice 9); `docs/plans/stage-0-workspace.md` records the App Store's version; Google Play's stays open (section 2) |
| React Native | Whatever the pinned SDK names (SDK 58: 0.88) | `npx expo install --fix` | Never set by hand |
| Next.js | 16.x (npm latest 16.5.0) | npm | The web lane checks Next's documentation when it starts |
| Fastify | 5.x (npm latest 5.12.8) | npm | Slice 4 |
| PostgreSQL | Supabase's major version | Slice 2 reads the major Supabase gives new projects from Supabase's documentation (17 on Tadayo's project in November 2026) and pins `ci`'s service to it; once `monbro-dev` exists (§5, item 4, asked before slice 5), `select version()` through the SQL editor or `ops` confirms it, and a mismatch is fixed in its own CI-configuration PR | The session has 16.15; `ci`'s service is the authority (ADR-020; `docs/LIMITATIONS.md`) |

## 2. The environment checks

| Check | Result | Where recorded |
|---|---|---|
| Docker's daemon, and pulls | Starts by hand (`sudo dockerd &`); pulled `postgres:17-alpine` | `docs/LIMITATIONS.md`, 2026-12-06 |
| The hosts in `docs/TECH-DESIGN.md` section 11 | All reachable, with `docs.fly.io` and `supabase.com/docs` | `docs/LIMITATIONS.md`, 2026-12-06 |
| Node 26 and pnpm | Node 26.14.0 through `/opt/nvm`; pnpm 12.26.0 through corepack | `docs/LIMITATIONS.md`, 2026-12-06 |
| Reading `main`'s protection | Classic protection: refused (403). Rulesets: readable (`gh api repos/beurni2/Mon-bro/rulesets/<id>`, `gh api repos/beurni2/Mon-bro/rules/branches/main`) | `docs/LIMITATIONS.md`, row added by PR #2 |
| Starting a workflow through REST | **Works:** `gh api -X POST repos/beurni2/Mon-bro/actions/workflows/app-preview.yml/dispatches -f ref=<branch>` answered 204 and started run 47913203071, green (slice 7, 2026-12-07; `docs/LIMITATIONS.md`). GitHub dispatches a workflow by hand only once the file is on `main` or has run on that branch | Slice 7 |
| The journal hook and the CodeRabbit switch | **Open:** checked in the first session started after PR #1 merged (6 December 2026, 23:23 UTC). The session that writes this plan started before it | The next session's first PR |
| The stores' Expo Go | The App Store's: 58.0.8 (the founder's iPhone, 6 December 2026). Google Play's: **open**, not readable from the session (section 5, item 9); Android's Expo Go also installs from expo.dev/go at SDK 58. Expo SDK 58, as the App Store's decides (section 1) | `docs/plans/stage-0-workspace.md`; `docs/LIMITATIONS.md`, 2026-12-07 |

Each thread that starts later (web, app) runs the checks for its own session: the hook, the CodeRabbit switch, `node --version`, `pnpm --version`, and records them in its first PR (`docs/MILESTONES.md`, "Lanes").

## 3. The slices, in order

One branch and one PR per slice, each from `main`. "Freeze" marks a workflow PR: before it goes up, every running thread confirms to the coordinator that it has no branch meant to merge, and nobody starts a branch until it has merged (`docs/MILESTONES.md`, "Lanes").

| # | Lane | Branch | What | Needs | Done when |
|---|---|---|---|---|---|
| 1 | shared | `api/st0-unpack` | The starter pack unpacked; the environment checks | | Merged as PR #1, 6 December 2026 |
| 1b | shared | `api/st0-plan` | This plan, handoff 1's brief, FQ16's answer (ADR-027) | | PR #2 merged |
| 2 | shared | `api/st0-ci` | **Freeze.** `.github/workflows/ci.yml` and `tools/ci/ci_steps.py`, adapted from Tadayo's (ADR-018): the two guards, the journal tools' tests, and steps that run as the workspace grows. The `evidence` branch made, as an orphan with a README | The founder's ruleset targeting `main` (§5, item 0) | `ci` green on its branch and on `main` after the merge; the founder adds `ci` as a required check; the protection read back |
| 3 | shared | `api/st0-workspace` | The pnpm workspace (`docs/TECH-DESIGN.md` section 3), TypeScript strict, lint and format; `packages/design-tokens` generated from `design/reference/brand/tokens/mon_bro.json` with its equality test; the copy lint in `packages/domain` (where `docs/TECH-DESIGN.md` section 9 tests it), run by `ci` through `pnpm lint:copy`. Its rules live with the code they check, and T58 still holds: they only get stronger, and weakening one is a finding | The SDK pin (R1) | `ci` green with the workspace's lint, typecheck and tests running |
| 4 | shared | `api/st0-contract` | `packages/contracts/openapi.json` for Stage 0's and Stage 1's endpoints, generated from TypeBox; the Prism mock with the specs' fixtures (Ben, Debby, the four zones, the six branches, Wednesday 2 December 2026) | | Merged; **then the web thread starts** (the coordinator, with the founder's agreement) |
| 5 | api | `api/st0-schema` | The bootstrap (`monbro_app`, the `app` schema; Supabase's roles in CI: ADR-020); the first migration closing the data API (ADR-012); identity and geography (spec §26); the time module and the dev clock (ADR-011); the authorization module (spec §32, §18); the privacy-matrix harness and the leak scanner, green on the routes that exist | | `ci` green against Postgres at Supabase's major; privacy and security review done |
| 6 | api | `api/st0-identity` | `POST /v1/auth/code`, `POST /v1/auth/verify`, refresh, sign-out, `GET` and `PATCH /v1/me`; spec §32's limits with answers that never say whether an account exists; `dev`'s test numbers; Studio's TOTP second factor; the staff-grant script for `ops` | | `ci` green; privacy and security review done |
| 7 | api | `api/st0-app-ci`, proved on `api/st0-app-check` (never merges) | **Freeze.** The `app` and `app-preview` workflows. The check branch holds a minimal Expo app at the pinned SDK | The Expo account and `EXPO_TOKEN` (§5, item 3) | Both workflows green, all jobs, on the check branch; an Expo Go link that opens on the founder's iPhone; **then the app thread starts** |
| 8a | api | `api/st0-image` | The API's and worker's image (ADR-024) | | Builds in `ci` |
| 8b | api | `api/st0-ops` | **Freeze.** `dev` on Supabase and Fly in Paris through the session pooler; the `ops` workflow (migrate, seed, dev clock, Supabase probe, staff grant) | `monbro-dev`, Fly, and the `dev` secrets (§5, items 4 and 5) | `ops` migrates and seeds `dev`; the probe passes; the founder's staff grant made |
| 8c | api | `api/st0-deploy-dev` | **Freeze.** `deploy-dev` on every push to `main`: migrate, the three Fly deploys, the probe | 8b | A merge to `main` deploys `dev` and the probe passes |
| 9 | app | `app/st0-shell` | The Expo app on `main`: the four tabs' honest empty states, Espace Pro's switch in Moi, B01 and B02 built from spec, the Lab, the Expo Go check (T61) | 7 | The app thread's own PR rules |
| 9 | web | `web/st0-shells` | `apps/site`'s placeholder home and the legal pages' places; `apps/studio`'s staff sign-in with the second factor and an empty S01 | 4, 6 | The web thread's own PR rules |
| 10 | web | `web/st0-web-ci` | **Freeze.** The `web` workflow | 9 (web) | Green, screenshots on `evidence` |
| 10 | app | `app/st0-release` | **Freeze.** `app-release`: the iOS upload to App Store Connect, Apple's processing state read back (FQ26), and an Android APK | The App Store Connect key, the bundle id and the app record (§5, item 6) | A build in App Store Connect with Apple's state printed |
| 10b | api | `api/st0-require-targets` | **Freeze.** `REQUIRE_TARGETS = True` in `tools/ci/ci_steps.py`, with `REQUIRED_IN`: every `ci` step then fails without its target, and `app`, `web` and `web-smoke` without each app's script (T58) | 9 (app) and 9 (web) merged | `ci` green on `main` with it True, before Gate 0; Gate 0's evidence quotes the line |
| 11 | app | `app/st0-sp1` | SP1, the preview loop | 7, 8c, 9 | `docs/spikes/SP1.md` |
| 11 | app | `app/st0-sp2` | SP2, the low-end phone (this plan gives SP2 to the app thread: it measures the app's Home on the `app` workflow's emulator) | 9 | `docs/spikes/SP2.md` |
| 11 | api | `api/st0-sp3` | SP3, time and money | 5 | `docs/spikes/SP3.md` |
| 12 | app | `app/st0-handoff-0` | Handoff 0's design PR, once the founder has the export back; it brings handoff 1's delivery in too, as both arrived before either reached `main` (taken first by the app thread, on 2026-12-08, so that slice 9 builds from the frames) | The export (§5, item 7) | `docs/design/handoff-0/check.md`, `docs/design/handoff-1/check.md`, and the files in `design/reference/` |

Gate 0 follows, with the evidence `docs/MILESTONES.md` lists, gathered by the lane that finishes last.

## 4. Risks

| # | Risk | What it would cost | What this plan does |
|---|---|---|---|
| R1 | **The App Store's Expo Go may not run the newest SDK.** Expo said on 4 May 2026 that Expo Go for SDK 55 was waiting for Apple's approval and that SDK 54 stayed on both stores. expo.dev/go now lists only SDK 58, and an Android APK for 58 is published, but nothing seen from the session confirms which SDK the App Store's Expo Go runs today (`apps.apple.com` isn't reachable from the session). Expo's fallback, `eas go`, puts a private Expo Go on TestFlight, which the founder's account can't use yet (FQ26) | If the app pins an SDK his iPhone's Expo Go doesn't run, no preview opens on it, and SP1 and Gate 0 fail | Ask the founder for the version his iPhone shows (§5, item 1) before slice 3, and pin that SDK. If it's older than 58, record it in `docs/LIMITATIONS.md` and in slice 3's PR, and keep T61's Expo Go check against that SDK. If Expo Go isn't on the App Store at all, stop and ask him |
| R2 | `main` isn't protected yet: the founder's ruleset of 6 December has the rules `docs/GITHUB.md` asks for but no target branch | A push to `main` or a force push would be allowed | He adds the default branch as the target (§5, item 0); slice 2 reads it back with `gh api repos/beurni2/Mon-bro/rules/branches/main` |
| R3 | GitHub refuses a workflow push or merge from the session | Slices 2, 7, 8b, 8c and 10 wait for the founder | `docs/GITHUB.md`, "Workflow files": the file goes to the founder to push or merge |
| R4 | Expo Go loads only projects the signed-in account owns (since 12 May 2026) | The preview doesn't open | The EAS project is made under the founder's Expo account, from his `EXPO_TOKEN`; he signs in to Expo Go with the same account |
| R5 | The session's PostgreSQL is 16, and Docker Hub sometimes refuses pulls | Local database tests differ from `ci` | Local checks first; `ci`'s Postgres at Supabase's major decides (ADR-020) |
| R6 | Apple holds or loses the upload (FQ26) | Gate 0's upload evidence is only Apple's error | `app-release` prints Apple's state or error; that is the evidence, and the founder quotes it to Apple |
| R7 | A slice found to need a product decision | A slice stops | `docs/QUESTIONS.md` first; otherwise a new FQ with a default, reserved through the coordinator |
| R8 | The ruleset also has `require_extra_approval_for_unattributed_changes: true`, a setting `docs/GITHUB.md` doesn't describe | A merge could ask for an approval that nobody can give: the founder authors every PR and can't approve his own | Read at the first merge after the target is added (PR #2's or slice 2's): if GitHub asks for an approval, the founder turns that setting off in the ruleset; recorded in `docs/LIMITATIONS.md` either way |

## 5. What's needed from the founder, by slice

Keys go only from the founder into GitHub, Supabase, Fly or Expo settings, never into a chat. GitHub environments: Settings → Environments → New environment, then "Add environment secret".

| # | When | What, exactly |
|---|---|---|
| 0 | Now, before slice 2 | **Fix the ruleset's target.** Settings → Rules → Rulesets → `main` → Target branches → Add target → Include default branch → Save |
| 1 | Now, before slice 3 | **Which Expo Go his iPhone has.** App Store → search "Expo Go" → the app's page → Version History: the newest version number (for example 58.0.6 means SDK 58). If Expo Go isn't installed, install it and sign in with his Expo account first |
| 2 | After slice 2's first run | **Add `ci` as a required check** in the `main` ruleset: Require status checks to pass → Add checks → `ci` (GitHub Actions). Leave "Require branches to be up to date" off |
| 3 | Before slice 7 | **Expo.** His Expo account's username (not a secret). An access token: expo.dev → Account settings → Access tokens → Create token, named "Mon Bro CI" → saved as `EXPO_TOKEN` in a GitHub environment named `preview` |
| 4 | Before slice 5 | **Supabase.** In his Pro organization: a new project `monbro-dev` in West EU (Paris), `eu-west-3`; its database password in his password manager; then Project Settings → Data API → off (ADR-012). The GitHub environment `dev` (Settings → Environments → New environment `dev`), with **Deployment branches → Selected branches → `main`**, so only jobs on `main` get its secrets (`docs/TECH-DESIGN.md` section 11). Slice 8b's PR names each secret before he adds it; the names it will propose: `DEV_DATABASE_URL` and `DEV_DATABASE_ADMIN_URL` (session pooler), `SUPABASE_ACCESS_TOKEN` (scoped to `monbro-dev`, with "Data API Config: Read") and `SUPABASE_PROJECT_REF` |
| 5 | Before slice 8b | **Fly.io.** His existing account. `docs/TECH-DESIGN.md` section 11 puts a deploy token per app in the `dev` environment: `FLY_API_TOKEN_API`, `FLY_API_TOKEN_SITE` and `FLY_API_TOKEN_STUDIO`, for `monbro-api-dev`, `monbro-site-dev` and `monbro-studio-dev` in `cdg`. An app-scoped deploy token can't create its app, so slice 8b's PR first gives the exact steps for making the three apps from his phone, checked against Fly's documentation on the day. **Fly secrets on `monbro-api-dev`**, named in slice 6's and 8b's PRs: `DATABASE_URL` (the runtime URL, as `monbro_app`), `SUPABASE_SERVICE_KEY`, and `DEV_TEST_CODES` (his `dev` test numbers and their codes, which he chooses and needs for Gate 0's sign-in). The session-signing key and the key that encrypts Studio's TOTP secrets are generated inside an `ops` run and set as Fly secrets without being printed, so nobody types them |
| 6 | Before slice 10 (app thread) | **Apple.** The bundle id `com.monbro.app` registered (Certificates, Identifiers & Profiles → Identifiers → +, App IDs, explicit); the app "Mon Bro" created in App Store Connect with it; an App Store Connect API key "Mon Bro CI" with the Admin role, saved as `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8` (the .p8 file's whole text) in a GitHub environment named `release` |
| 7 | When Claude Design delivers handoff 0 | **The export**, attached in the app thread once it has started (or from Claude Design to Claude Code on the web, naming "handoff 0") |
| 8 | Once handoff 0's sheet is on `main` | **Send handoff 1** (§6) in the same Claude Design project as handoff 0 |
| 9 | Whenever convenient, if he has an Android phone | **Google Play's Expo Go version.** Play Store → search "Expo Go" → the app's page → "About this app" → Version (58.x means SDK 58). Without an Android phone, nothing is needed: Android's Expo Go installs from expo.dev/go |

## 6. Design handoff 1: Stage 0 and Stage 1

The states Stage 0 and Stage 1 build with no final frame (`docs/DESIGN-HANDOFF.md`, "When to write a handoff"): 56 states and 5 narrow or large-text frames. "B29 / Suppression du compte" and "S14 / Historique" are left out: the inventory puts them in Stage 8. The web lane's states (S01 to S14) are listed here for it, since it hasn't started. Send it only once handoff 0's component sheet is on `main`, in the Claude Design project that made handoff 0. The app lane copies this brief into `docs/design/handoff-1/brief.md` when it records the handoff, and marks each state `requested 1` in `design/reference/INVENTORY.md` when it is sent.

```
Design handoff 1: Mon Bro's sign-in, preferences, first Home states, Espace Pro's set-up, and Founder Studio's first screens

Sources: the linked Mon-bro repository: docs/mon-bro-uiux-spec-v1.md, docs/mon-bro-build-spec-v1.md, docs/mon-bro-brand-guide-v1.md, the brand in design/reference/brand/ (tokens/mon_bro.json, logos/, icons/, templates/), the renders in design/reference/ux-v1/, and the component sheet in design/reference/components/. If the repository isn't linked: the attached Mon Bro UI/UX specification PDF, build specification PDF, brand guide PDF, brand folder and the component sheet you drew in handoff 0. Use the brand's tokens and the component sheet as they are.

What to design: one frame per state, 390×844 points (Studio's desktop frames 1280×800), each titled with the state's exact name below, in the order listed (if an export loses the titles, the order identifies the frames). None of these states has a render; build each from the component sheet and the specification, and B04's two states from your "B04 / Entrée" frame of handoff 0.

Buyer app, welcome and sign-in (UI/UX spec §04, screens B01 and B02; build spec §02, §03 and §32):
1. "B01 / Nouvel invité": first open, as a guest, with the way to browse before signing in.
2. "B01 / Invité de retour": a guest who has browsed before.
3. "B01 / Lien conservé": opened from a shared link; the link is kept through sign-in.
4. "B02 / Numéro": phone entry with the +226 prefix labelled.
5. "B02 / Code": the six-digit code, with the masked destination.
6. "B02 / Code invalide": the code refused, with its inline message.
7. "B02 / Renvoi en attente": the resend timer counting down (the server sets it).
8. "B02 / Numéro perdu": the recovery path for a buyer who lost their number.
9. "B02 / Vérification interrompue": verification left and resumed.

Buyer app, preferences and zones (UI/UX spec §04 and §15, screens B03 and B29):
10. "B03 / Nom et ville".
11. "B03 / Zones": "Où fais-tu tes achats ?", choosing default zones in Ouagadougou.
12. "B03 / Intérêts": optional interests, skippable.
13. "B03 / Choix d'invité restaurés": a guest's earlier choices restored after sign-in.
14. "B03 / Localité inactive": a city Mon Bro doesn't serve yet.
15. "B03 / Aucune zone": trying to continue with no zone chosen.
16. "B29 / Mes zones": profile, zones, notifications and privacy.
17. "B29 / Modifications non enregistrées": leaving with unsaved changes.
18. "B29 / Récupération nécessaire": the account needs recovery.

Buyer app, Home (UI/UX spec §05, screen B04):
19. "B04 / Peu d'offres": a sparse market, with an honest empty state, starting from handoff 0's "B04 / Entrée".
20. "B04 / Données anciennes": offline or stale, with the time of the last refresh, starting from handoff 0's "B04 / Entrée".

Espace Pro, set-up (UI/UX spec §16, screens M01 to M03; build spec §18), in the vous form:
21. "M01 / Entreprise": the business.
22. "M01 / Première boutique": the first branch.
23. "M01 / Dossier incomplet": an incomplete application, saved.
24. "M02 / En examen": submitted, under review.
25. "M02 / Informations demandées": information requested, with what to resubmit.
26. "M02 / Approuvée".
27. "M02 / Restreinte": approved with a stated capability restricted.
28. "M02 / Refusée".
29. "M02 / Plans d'offre en attente": approved, with eligibility for Plans d'offre still pending (a separate status from approval: build spec §18).
30. "M03 / Changer de boutique": switching the active branch.
31. "M03 / Garder le brouillon": "Garder le brouillon pour Pissy ?" before switching away from an unsaved draft.
32. "M03 / Rôle actif": the active role shown.

Espace Pro, catalog, stock, storefront and staff (UI/UX spec §16, screens M07, M11, M20, M21; build spec §09 and §18):
33. "M07 / Recherche": searching the shared catalog for an exact reference.
34. "M07 / Produit proposé": proposing a missing product.
35. "M07 / En revue": tracking a proposal under review.
36. "M11 / Comptage": counting a branch's stock.
37. "M11 / Historique": allocation history.
38. "M11 / Écart": reporting a discrepancy.
39. "M11 / Allocation refusée": an over-allocation blocked.
40. "M20 / Fiche": profile and address.
41. "M20 / Horaires": opening hours.
42. "M20 / Aperçu public": the preview of the public display.
43. "M21 / Inviter": inviting a staff member.
44. "M21 / Droits par boutique": effective capabilities per branch.
45. "M21 / Accès retiré": access revoked.

Founder Studio, at 1280×800 (UI/UX spec §19 and §20, screens S01, S02, S03, S14; build spec §19 and §32), in the vous or neutral form:
46. "S01 / Connexion": staff sign-in with the phone code, then a second factor (an authenticator app's six-digit code). See question 1.
47. "S01 / Bureau": the overview.
48. "S01 / Activer une zone": activating a locality, after a preview of the affected branches and opportunities.
49. "S01 / Désactiver": deactivating, after a preview.
50. "S02 / Variantes manquantes": catalog suggestions with missing variants and packaging.
51. "S02 / Fusion": merging duplicates, after a preview, with historical references kept.
52. "S03 / Dossier": a merchant's verification evidence.
53. "S03 / Correction demandée": requesting changes.
54. "S03 / Décision": approving, or restricting a stated capability.
55. "S14 / Droits": staff access.
56. "S14 / Interrupteurs": feature switches, with their impact and the reason asked; paid joins shown off outside dev.

Narrow and large-text frames:
57. "B02 / Code / 320" and 58. "B02 / Code / 200 %".
59. "B03 / Zones / 320" and 60. "B03 / Zones / 200 %".
61. "M02 / Plans d'offre en attente / 200 %".

Content: the specs' fixtures only. Ben (zones Gounghin, Pissy, Patte d'Oie; Ouaga 2000 added for his television plan) and Debby (Pissy and Gounghin). Shops: Boutique A · Gounghin, Wend Électronique · Pissy, Maison Awa · Gounghin, Alimentation Wend · Pissy, Comptoir Issa · Patte d'Oie, Boutique Issa · Ouaga 2000. Today is Wednesday 2 December 2026 in Ouagadougou. Phone numbers are visibly fictional and masked where the specification masks them. Amounts as the specs give them. No product photograph: use the component sheet's labelled missing-photo state. Never a real, stock or generated photograph.

Rules that apply: UI/UX spec §01 to §05, §15, §16, §19, §20, §22, §23, and the screen indexes §24 to §27; build spec §02, §03, §09, §18, §19 and §32. Tu with buyers, vous with shops, vous or a neutral verb in Studio. The specs' exact strings. Amounts as "15 000 F CFA" with narrow no-break spaces. Dates with the day and hour ("4 décembre à 18 h"). Touch targets of at least 48 points. Source Sans 3 with tabular figures for amounts, included in the export. Meaning never by colour alone. Coral #E05C48 never carries body-size text. No phone status bar; mark where Android's Back applies.

Questions I need answered in the design:
1. Studio's sign-in has no render. Show where the second factor sits: a second step after the phone code, or on the same screen; and how a wrong or expired authenticator code reads.
2. M02 shows two statuses that the build spec keeps apart: the merchant's approval and the eligibility for Plans d'offre. Show how both read on one screen without one looking like the other.

Export: a .zip holding a PNG at 2× of every frame, a PDF or SVG with editable text of the same, and the fonts used. If you add any token, a JSON naming it, kept apart from the brand's tokens.
```

**Where the result goes.** Attach Claude Design's export in the app thread, or send it from Claude Design to Claude Code on the web in a session on `beurni2/Mon-bro`, naming "handoff 1" and the branch `app/st0-handoff-1`. An export over 25 MiB can't go through GitHub's upload page. The app lane checks it into `docs/design/handoff-1/check.md` and brings it in through its own design PR.
