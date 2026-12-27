#### 2026-12-27 07:44 UTC · api · api/st6-contract-buyer · PR none

**Did:** merged `main` at `9f8f742` into the branch: PRs #440 to #455 and #457. Conflicts only in this lane's journal and progress files, in the state of `docs/journal/shared.md` and in the number of operations `packages/contracts/src/contract.test.ts` pins, now 304. One description corrected with it: a shop's page lists its plans that take nobody new too (`packages/contracts/src/schemas/counter.ts`). `openapi.json` written again.

**Why:** Stage 6's building is open: the corrections the founder put before it are on `main` (the coordinator, 07:40 UTC). The app and web lanes wait for this contract.

**Verified:** the contract's own tests, types, lint and `openapi.json` on the merged tree; the types of the API, of Studio, of the site and of the app against it.

**Not verified:** nothing serves the seven operations yet (`services/api/src/routes.ts` `PLANNED`).

**Decisions and questions:** None.

**Next:** two things the app lane asked for, in the next commit: whether joining gave back a place the buyer already had, and what the contract says when a buyer leaves before the partner has answered. Then a fresh review, `main` again with PR #456 in it, and the pull request.
