#### 2026-12-27 21:09 UTC · web · web/st6-plan-words · PR none

**Did:** Two of Studio's pages speak of Plans d'offre.
- S09, a payment's page: « Voir le plan » when what was bought was in a plan.
- S02, archiving a product: how many running plans still sell it, only when there are some; each goes on to its end on the same terms; the sentence on the shops' units leaves out those kept for a plan.
- `design/reference/INVENTORY.md`: both rows.
- `apps/studio/e2e/build-id.ts`, `sentHtml` in `e2e/helpers.ts`: the specs that look for ids a page shouldn't carry read it without its build's random id, where Next writes it. On 27 December that id began with `br_` and stopped `main`'s `ci` at `ace851ea7` (run 52168313070).
- Records PR #481, merged on 2026-12-27 at 21:08 UTC (`3abdd2c76`), on the founder's card of 21:08 UTC.

**Why:** The first part of slice 7 of `docs/plans/stage-6-web.md`; FQ78 (an archived product's running plans still sell and hand over).

**Verified:** 1,661 unit tests; `tsc`, ESLint, Prettier, the copy lint; the browser specs of payments and of archiving (23 tests), their pictures looked at; seven of the eight specs that look for ids (111 tests) on a build whose id begins with `br_`. Two fresh reviews, their points fixed but one: the scan for operators' ids can still read `usr_` in a build's id, about once in 930,000 builds, and keeps its exemption as narrow as it is (T58).

**Not verified:** Against the real server: both facts come with the api lane's later slices. `ci` on this commit.

**Decisions and questions:** None.

**Next:** `ci` green, the PR, its approval; then slice 7's other words once the api lane has them.
