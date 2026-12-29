#### 2026-12-29 01:33 UTC · api · api/st6-product-photos · PR none

**Did:** `getCampaign` no longer has an example of a plan with photographs. `packages/contracts/src/contract.test.ts` still checks that no example of it names one without the other.

**Why:** `ci` 52424184005's `node` job failed: the public site's unit tests (`apps/site/src/plan.test.ts`) list every example of `getCampaign`, and that file is the web lane's. The field itself broke nothing.

**Verified:** in the session: the unit tests of the public site (93), of Studio and of the contract (2,621); `openapi.json` up to date. Every other job of that run passed.

**Not verified:** `ci` on this commit.

**Decisions and questions:** the app and web lanes show a plan with photographs in their own tests, from `getCatalogEntry`'s example `photos`.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go.
