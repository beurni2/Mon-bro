#### 2027-01-02 10:36 UTC · api · api/st7-sample-members · PR none

**Did:** a Plan d'achat for an exact product says its number details as exact (`detailsOf`, `services/api/src/buying-plan-view.ts`): `comparison` is `equal` for a variant, and stays the category's for a family. The contract's sentence on a number detail says so.

**Why:** the web lane played the server with its pages: a plan for a television of exactly 43 inches read « au moins 43 pouces » on the public page, in Studio and in the app. B33, W04, S05; T64.

**Verified:** `tests/src/requests/buying-plans.test.ts` (31), whose case for an exact product now expects `equal`, and a family's still `at_least`; the lists', answers', Studio's and sample members' tests (51); contract (2,925), types and lint.

**Not verified:** nothing on `dev`.

**Decisions and questions:** none. Which shops may answer doesn't rest on these details: an exact product is matched by the variant itself (`app.matching_registrations`).

**Next:** `ci`, the PR, its merge; then the founder's tries on `dev`.
