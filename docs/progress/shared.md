# Progress: shared

The short view of what all three lanes share: done, in progress, next, blockers. The api lane keeps it (ADR-014) (ADR-037). The full view is the journal: `docs/journal/shared.md`.

- **Done:** the starter pack, unpacked on `main` by PR #1 (2026-12-06), with Stage 0's environment checks; the Stage 0 plan, PR #2 (2026-12-06); `ci`, PR #3 (2026-12-07), green on `main` and a required check of the `main` ruleset since 2026-12-07; slice 3, PR #4 (2026-12-07): the pnpm workspace, `packages/design-tokens` and the copy lint (ADR-028, ADR-029); FQ27's answer in the copy lint, PR #5 (2026-12-07); slice 4, PR #6 (2026-12-07): `packages/contracts`, the v1 contract (52 operations), `openapi.json` and the Prism mock (ADR-031). The web thread started after it. Handoffs 0 and 1 came back and passed the api thread's checks (kept in the project's files for the app lane). FQ16 decided: `com.monbro.app` (ADR-027). FQ27 decided: the product names always capitalised (ADR-030). Expo SDK 58, from the founder's App Store Expo Go 58.0.8.
- **Done since:** the December 10 specifications (PRs #84 to #89); Stages 1 and 2; Gate A, passed on 2026-12-18 at 16:29 UTC (`docs/GATES.md`); Stage 2A's slices in the three lanes.
- **In progress (2026-12-23):** the choice of the language model (three on the same 75 sentences, on `dev`, from 00:00 UTC on 2026-12-24); Studio's redesign (ADR-066) and the simpler apps (ADR-067).
- **Earlier, done:** ADR-037's move (the journal, progress and the inventory's counts split per lane), under the coordinator's freeze of 20:35 UTC on 2026-12-09; its checks merged as PR #49 (`ef82f6f`).
- **Done, Gate 0:** the founder passed it on 2026-12-08 at 20:06 UTC ("Gate 0 passed you can start stage 1"); the report is `gates/gate-0/gate-0.pdf` on `evidence`, recorded in `docs/GATES.md`.
- **Next:** Stage 3, Le Prix du Jour, once the founder says to start it; then Stage 4, and Gate B.
- **Blockers / waiting for the founder:** the model's choice once its figures are in; ADR-068; the open questions in `docs/QUESTIONS.md`, whose defaults stand meanwhile.
