#### 2026-12-14 19:30 UTC · api · api/st2-reference · PR none

**Did:** Recorded PR #151's merge (`f617629`, 19:02 UTC; `main`'s `ci` 49367441834 green, `deploy-dev` 49367441957 applied 0024 and its probe passed 89 of 89). Made the request's `reference` required on `Intent`, `IntentSummary` and `leadFields` (`LeadSummary`, `Lead`) in `packages/contracts/src/schemas/intents.ts`, its description's "optional until" sentence dropped; `openapi.json` regenerated. `docs/journal/api.md` sections 1, 2 and 4; `docs/progress/api.md`.
**Why:** The app lane's PR #150 (`b05038f`) put `reference` in every typed fixture and asked for it required (19:25 UTC); the server has served it on every request since slice 3's part 1 (FQ48).
**Verified:** In the session: root `pnpm run typecheck` (with `apps/mobile` and `apps/studio`); `packages/contracts` 1336; `node scripts/openapi.ts check`; `services/api` 223; `tests/src/requests/requests.test.ts` and `leads.test.ts` 55 of 55 against Docker's Postgres 17.11; eslint; `format:check`.
**Not verified:** `ci` on this commit.
**Decisions and questions:** None.
**Next:** push, `ci`, the PR and the founder's card (`docs/journal/api.md` section 1, "Next, in order", 2); then slice 4, offers.
