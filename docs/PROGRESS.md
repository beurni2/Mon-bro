# Progress

Keep this current. It's the short view, and the first file the next session reads after the journal's state section. Each lane keeps its own section; the api lane keeps "Shared".

## Shared

- **Done:** the starter pack, unpacked on `main` by PR #1 (2026-12-06), with Stage 0's environment checks; the Stage 0 plan, PR #2 (2026-12-06); `ci`, PR #3 (2026-12-07), green on `main` and a required check of the `main` ruleset since 2026-12-07; slice 3, PR #4 (2026-12-07): the pnpm workspace, `packages/design-tokens` and the copy lint (ADR-028, ADR-029); FQ27's answer in the copy lint, PR #5 (2026-12-07); slice 4, PR #6 (2026-12-07): `packages/contracts`, the v1 contract (52 operations), `openapi.json` and the Prism mock (ADR-031). The web thread started after it. Handoff 0 came back and passed the api thread's check. FQ16 decided: `com.monbro.app` (ADR-027). FQ27 decided: the product names always capitalised (ADR-030). Expo SDK 58, from the founder's App Store Expo Go 58.0.8.
- **In progress:** handoff 1, sent to Claude Design at the founder's choice (2026-12-07).
- **Next:** slices 5 to 8c, and 10b once both slice 9 PRs merge (`docs/plans/stage-0.md`).
- **Blockers / waiting for the founder:** handoff 1's export; the accounts and keys, by slice, in `docs/plans/stage-0.md` section 5 (Supabase `monbro-dev` before slice 5, Expo before slice 7).

## api lane

- **Done:** the shared slices above, as the one session.
- **In progress:** PR #7, the French formatter for amounts and dates, `packages/domain/src/format/` on `api/st0-format` (`docs/plans/stage-0-format.md`; FQ29), which the web lane asked for: ready, waiting for the founder. PR #9, Studio's sign-in in the contract on `api/st0-signin-contract` (`docs/plans/stage-0-signin-contract.md`), from the web lane's reviews: no account or session for a non-staff Studio sign-in, the code checked before the number, codes and second-factor tokens bound to their installation, the enrolment fixture.
- **Next:** both merges, each telling the coordinator for the web lane; slice 5 once Supabase `monbro-dev` exists; slice 6 enforces PR #9's sign-in rules.
- **Needs from the other lanes:** none.

## app lane

- **Done:**
- **In progress:**
- **Next:**
- **Needs from the other lanes:**

## web lane

- **Done:**
- **In progress:**
- **Next:**
- **Needs from the other lanes:**
