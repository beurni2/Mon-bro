#### 2026-12-27 01:15 UTC · api · api/st6-contract-buyer · PR none

**Did:** Stage 6's slice 2a: the contract of the Plans d'offre for a buyer and a guest (`packages/contracts/src/{schemas,operations,fixtures}/campaigns.ts`, `campaigns.test.ts`; `docs/plans/stage-6-contract.md` section 1). Seven operations: the list, a plan, the same plan with the buyer's own place, their running plans, the quote, joining, leaving. `QUOTE_STALE` and `CAMPAIGN_FULL` with their words. A payment names its plan and gives the partner's page to open (`pay_url`); a shop's public page gives its open plans. Three formatters in `packages/domain/src/format` (`formatDayTime`, `formatDay`, `formatTime`). ADR-078 and ADR-079 marked approved, and PR #441's merge recorded.

**Why:** the app and web lanes build their pages on the mock from the start (`docs/plans/stage-6-api.md` section 9). The day, the hour and both were asked for by the web lane for W01, and the app's pages need them too.

**Verified:** `openapi:check`; 2 421 contract tests, each example of a plan recomputed with the domain's arithmetic; the domain's, the API's, `tools/ops`' and Studio's unit tests; the types of Studio and of the app; the copy lint. The app lane's rules on a plan's answers pass on every example (its note of 00:56 UTC).

**Not verified:** nothing serves these operations; each answers as a path the API doesn't have until its slice.

**Decisions and questions:** none new. A plan may hold ten prices in the contract, and four on the server (FQ131), so the limit can move without a new app.

**Next:** its pull request and the founder's card; then `api/st6-contract-shop`.
