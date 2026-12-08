# Progress

Keep this current. It's the short view, and the first file the next session reads after the journal's state section. Each lane keeps its own section; the api lane keeps "Shared".

## Shared

- **Done:** the starter pack, unpacked on `main` by PR #1 (2026-12-06), with Stage 0's environment checks; the Stage 0 plan, PR #2 (2026-12-06); `ci`, PR #3 (2026-12-07), green on `main` and a required check of the `main` ruleset since 2026-12-07; slice 3, PR #4 (2026-12-07): the pnpm workspace, `packages/design-tokens` and the copy lint (ADR-028, ADR-029); FQ27's answer in the copy lint, PR #5 (2026-12-07); slice 4, PR #6 (2026-12-07): `packages/contracts`, the v1 contract (52 operations), `openapi.json` and the Prism mock (ADR-031). The web thread started after it. Handoffs 0 and 1 came back and passed the api thread's checks (kept in the project's files for the app lane). FQ16 decided: `com.monbro.app` (ADR-027). FQ27 decided: the product names always capitalised (ADR-030). Expo SDK 58, from the founder's App Store Expo Go 58.0.8.
- **In progress:** nothing shared.
- **Next:** slices 8b and 8c, and 10b once both slice 9 PRs merge (`docs/plans/stage-0.md`).
- **Blockers / waiting for the founder:** Fly's tokens, once slice 8b's `ops` workflow is on `main` (`docs/plans/stage-0-ops.md` section 4, steps 7 and 8). Done on 2026-12-08 at 02:56 UTC: steps 1 to 6, the six Supabase and test-number secrets in the GitHub environment `dev`. Done on 2026-12-07: Supabase `monbro-dev` (Paris, data API off, PostgreSQL 17.12); the GitHub environment `dev` (made at 19:09 UTC, limited to `main`); Expo (the founder's account, environment `preview` with `EXPO_TOKEN`); Apple (App ID `com.monbro.app`, the App Store Connect record "Mon Bro", environment `release` with `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_KEY_P8`).

## api lane

- **Done:** the shared slices above, as the one session; PR #7 (2026-12-07), the French formatter for amounts and dates (FQ29), for the web lane; PR #9 (2026-12-07), Studio's sign-in rules in the contract; slice 5, PR #10 (2026-12-07): the bootstrap and migrations 0001 to 0003, the dev clock and the time module, the authorization module and projections, the API with the health check, the privacy matrix and the leak scanner; slice 6, PR #15 (2026-12-07): the phone sign-in, sessions, Studio's second factor, `GET` and `PATCH /v1/me`, the Studio overview, migration 0004 and the staff-grant script; slice 7, PR #16 (2026-12-08): the `app` and `app-preview` workflows, green on the check branch, with an Expo Go link the founder opened; slice 8a, PR #17 (2026-12-08): the API's image, built and checked in `ci`; ADR-034, PR #19 (2026-12-08), approved with it.
- **In progress:** slice 8b, in two PRs (guard 1; `docs/plans/stage-0-ops.md`). PR 1, [PR #20](https://github.com/beurni2/Mon-bro/pull/20) on `api/st0-ops-scripts`, reviewed (every finding fixed or answered, ADR-035 proposed), waiting for the founder: the API's link to Supabase's session pooler with TLS pinned to Supabase's root, and `tools/ops`, the nine scripts `ops` will run (Fly apps, bootstrap, migrate, dev clock, seed, keys, test codes, staff grant, Supabase probe), tested against fakes of `flyctl` and Supabase and against Postgres.
- **Next:** PR #20's approval and merge; then PR 2, `api/st0-ops` (the `ops` workflow and `tools/ci/ops_steps.py`, under a freeze); which pins `monbro-dev`'s project reference (asked of the founder); then the founder's Fly tokens and the `ops` runs on `dev`; then slice 8c (`deploy-dev`); slice 10b once both slice 9 PRs merge.
- **For the other lanes:** from slice 8a, `ci`'s `web` step builds the API's image, so running it in a session needs Docker (`docs/JOURNAL.md` section 1.1, "How to run"); `pnpm --filter '!@monbro/api' -r run build` builds the web apps without it. The root `.dockerignore` lets nothing in, so each Dockerfile needs its own `<Dockerfile>.dockerignore` beside it.
- **Needs from the other lanes:** none. The app lane can start (slice 7 merged): the app's side of the `app` workflow's contract is in `docs/JOURNAL.md` section 0.2.

## app lane

- **Done:** started on 2026-12-08 at 00:49 UTC, once slice 7 (PR #16) merged.
- **In progress:** the design PR `app/st0-handoff-0`: handoffs 0 and 1 into `design/reference/` (slice 12, taken first).
- **Next:** slice 9 (`app/st0-shell`), B01 and B02 from handoff 1's frames; then slices 10 and 11 (`docs/plans/stage-0.md`).
- **Needs from the other lanes:** none.

## web lane

- **Done:** started on 2026-12-07 at 12:29 UTC, once slice 4 (PR #6) merged.
    - Slice 9 (web), PR #8, merged at 14:54 UTC (`72675a1`): `apps/site` and `apps/studio`'s shells, the copy rule `monbro/no-inline-copy` (ADR-028), Next's and React's lint (ADR-029).
    - PR #11, merged at 16:53 UTC (`d4858d3`): Studio's dates from `@monbro/domain/format`; PR #9's contract (the installation id on all four sign-in calls, FORBIDDEN for a number without Studio's role); S01 / Connexion and S01 / Bureau built from handoff 1's F46 and F47, with D5 settled (`docs/plans/stage-0-web-studio-frames.md`).
    - Slice 10 (web), PR #12, merged at 17:52 UTC (`b223a6e`) under a freeze: the `web` workflow, which puts the touched apps' screenshots and contact sheets on `evidence` (`tools/ci/web_evidence.py`); green on `main`, `evidence` under `main/b223a6e/web/`.
    - PR #13, merged at 18:17 UTC (`b4f9e74`): `docs/TECH-DESIGN.md` section 10's `web` row as built, with ADR-032 (approved with it).
- **In progress:** `web/st0-studio-cookies` (`docs/plans/stage-0-studio-cookies.md`, ADR-033): Studio's sign-in steps and session sealed with AES-256-GCM under `MONBRO_STUDIO_COOKIE_KEY`, answering PR #8's privacy review before Studio goes on `dev`.
- **Next:** the web lane's Stage 0 slices are done. Its part of Gate 0 is Studio's sign-in with its second factor, and the site's placeholder, on `dev`: once the api lane's slice 6 (identity) and slices 8b and 8c (`dev`, `monbro-site-dev` and `monbro-studio-dev`) have merged, sign in on `dev` with a test number, screenshot both apps there, and write the web lane's part of the Gate 0 report. Stage 1's web slices wait for Gate 0.
- **Needs from the other lanes:**
    - **api:** slices 8b and 8c deploy both web apps with `pnpm build` and `next start`; Studio's Fly app needs `MONBRO_API_URL` set to the API's address (`apps/studio/src/config.ts`) and the secret `MONBRO_STUDIO_COOKIE_KEY` (32 random bytes in base64url), which slice 8b's `ops` run generates and sets without printing it, like `SESSION_KEY` and `TOTP_KEY` (ADR-033); without either, Studio's server refuses to start (`apps/studio/instrumentation.ts`): it logs why and answers every path with a 500, so the Fly health check can be any path, `/connexion` for instance. Limits are per number and per installation; if slice 6 adds a per-address guard, Studio forwards the caller's address or limits its own calls (settle with the api lane then).
    - **app:** handoff 1's delivery into `design/reference/claude-design/handoff-1/` and its final frames into `screens/` (the design PR); Studio's rows already point at F46 and F47. The next handoff should draw S01's states that F46 and F47 don't (`docs/plans/stage-0-web-studio-frames.md`, "For the next handoff"). `eslint.config.js` already applies `monbro/no-inline-copy` to every `apps/**/*.tsx`, `apps/mobile` included, with `accessibilityLabel` and `accessibilityHint`; the app lane adds anything else React Native needs, and Expo's own lint settings (ADR-029).
