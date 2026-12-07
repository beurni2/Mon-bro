# Progress

Keep this current. It's the short view, and the first file the next session reads after the journal's state section. Each lane keeps its own section; the api lane keeps "Shared".

## Shared

- **Done:** the starter pack, unpacked on `main` by PR #1 (2026-12-06), with Stage 0's environment checks; the Stage 0 plan, PR #2 (2026-12-06); `ci`, PR #3 (2026-12-07), green on `main` and a required check of the `main` ruleset since 2026-12-07; slice 3, PR #4 (2026-12-07): the pnpm workspace, `packages/design-tokens` and the copy lint (ADR-028, ADR-029); FQ27's answer in the copy lint, PR #5 (2026-12-07); slice 4, PR #6 (2026-12-07): `packages/contracts`, the v1 contract (52 operations), `openapi.json` and the Prism mock (ADR-031). The web thread started after it. Handoffs 0 and 1 came back and passed the api thread's checks (kept in the project's files for the app lane). FQ16 decided: `com.monbro.app` (ADR-027). FQ27 decided: the product names always capitalised (ADR-030). Expo SDK 58, from the founder's App Store Expo Go 58.0.8.
- **In progress:** nothing shared.
- **Next:** slices 5 to 8c, and 10b once both slice 9 PRs merge (`docs/plans/stage-0.md`).
- **Blockers / waiting for the founder:** the accounts and keys, by slice, in `docs/plans/stage-0.md` section 5 (Supabase `monbro-dev` before slice 5, Expo before slice 7).

## api lane

- **Done:** the shared slices above, as the one session; PR #7 (2026-12-07), the French formatter for amounts and dates, `packages/domain/src/format/` (`docs/plans/stage-0-format.md`; FQ29), which the web lane asked for.
- **In progress:** PR #9, Studio's sign-in in the contract on `api/st0-signin-contract` (`docs/plans/stage-0-signin-contract.md`), from the web lane's reviews: no account or session for a non-staff Studio sign-in, the code checked before the number, codes and second-factor tokens bound to their installation, the enrolment fixture: reviewed, waiting for the founder.
- **Next:** PR #9's merge, then telling the coordinator for the web lane; slice 5 once Supabase `monbro-dev` exists; slice 6 enforces PR #9's sign-in rules.
- **Needs from the other lanes:** web lane: once PR #9 merges, send `installation_id` on Studio's code request and enrolment; the api lane then makes both required, no later than slice 6's routes.

## app lane

- **Done:**
- **In progress:**
- **Next:**
- **Needs from the other lanes:**

## web lane

- **Done:** started on 2026-12-07 at 12:29 UTC, once slice 4 (PR #6) merged. Slice 9 (web), PR #8, merged at 14:54 UTC (`72675a1`): `apps/site` and `apps/studio`'s shells, the copy rule `monbro/no-inline-copy` (ADR-028), Next's and React's lint (ADR-029).
- **In progress:** `web/st0-studio-frames` (`docs/plans/stage-0-web-studio-frames.md`): Studio's dates from `@monbro/domain/format`; PR #9's contract (the installation id on all four sign-in calls, FORBIDDEN for a number without Studio's role at the code or since it, a session answered to a Studio code never kept); S01 / Connexion and S01 / Bureau built from handoff 1's F46 and F47, with D5 settled. Three independent reviews done and their findings fixed or answered; PR #11 open, waiting for the founder's approval.
- **Next:** slice 10 (web), `web/st0-web-ci`: the `web` workflow, under a freeze, once this PR has merged.
- **Needs from the other lanes:**
    - **api:** Studio now sends `installation_id` on all four sign-in calls, so `CodeRequest` and `SecondFactorEnrollmentRequest` can make it required once this PR merges (the contract says "until Studio sends it"). Section 1.3's design line needs the inventory's new counts (287 states, 52 web; 2 built, 4 built from components). PR #7's formatter and PR #9's contract are in this branch. Limits are per number and per installation; if slice 6 adds a per-address guard, Studio forwards the caller's address or limits its own calls (settle with the api lane then).
    - **app:** handoff 1's delivery into `design/reference/claude-design/handoff-1/` and its final frames into `screens/` (the design PR); Studio's rows already point at F46 and F47. The next handoff should draw S01's states that F46 and F47 don't (the plan's "For the next handoff"). `eslint.config.js` already applies `monbro/no-inline-copy` to every `apps/**/*.tsx`, `apps/mobile` included, with `accessibilityLabel` and `accessibilityHint`; the app lane adds anything else React Native needs, and Expo's own lint settings (ADR-029).
