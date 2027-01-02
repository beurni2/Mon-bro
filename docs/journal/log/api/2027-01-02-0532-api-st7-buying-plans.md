#### 2027-01-02 05:32 UTC · api · api/st7-buying-plans · PR none

**Did:** the Plans d'achat themselves (Stage 7, slice 3): `db/migrations/0120_buying_plans.sql` (the plan, its zones, its members and theirs, with what never changes) and six operations in `services/api/src/buying-plans.ts`: `createBuyingPlan`, `getBuyingPlan`, `getMyBuyingPlan`, `setBuyingPlanMembership`, `leaveBuyingPlan`, `closeBuyingPlan`. Who reads one is `services/api/src/authz/buying-plans.ts`; what an answer says, `buying-plan-view.ts`. Three limits (FQ179) and sixty changes in ten minutes. The privacy matrix plays its three roles now (the plan's creator, a member, someone who isn't in it). Two leftovers of Stage 6: `starting_xof` is in no answer of the contract (a write still takes it, T54), and `catalog-changes.test.ts` and `campaign-guidance.test.ts` take away their places. The journal records PR #629's merge.

**Why:** `docs/plans/stage-7-api.md` section 9; spec §7, §8; B32, B33.

**Verified:** `tests/src/requests/buying-plans.test.ts` (31) and `tests/src/db/buying-plans.test.ts` (7), with the files around them (`campaign-reads`, `campaign-drafts`, `campaign-guidance`, `catalog-changes`); the whole privacy step, its three parts, on the code as committed; `packages/contracts` (2,925), types and lint of every package, the copy lint, and the types and tests of the app (6,327), the site and Studio. Two fresh readers; their remarks and the answers are in the pull request.

**Not verified:** nothing on `dev`: the switch `buying_plans` stays closed there until slice 6. The lists, the public page and their speed come with slice 4.

**Decisions and questions:** a switch closed for a zone, a shop or an address is the shops' affair; buyers look at their city's. Joining sends no event. Someone who chose no city can't start one (`ZONE_NOT_ACTIVE`). A number a family asks for is refused once it has as many digits as a telephone's (T13). The zones still open, sent at the version read, are a choice, so one that closed meanwhile doesn't come back; sent from an older page they change nothing. FQ180 and FQ183 stand on their defaults.

**Next:** `ci`, the PR, the founder's card. Then slice 4. At 20:59 UTC, read the founder's plan on `dev` and tell the app lane.
