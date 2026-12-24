#### 2026-12-24 08:46 UTC · api · api/st3-confirm-prices · PR none

**Did:** Stage 3's slice 4a (`docs/plans/stage-3-confirm-prices.md`): a shop's price list and its daily confirmation, `listBranchPrices` and `confirmBranchPrices` (`services/api/src/branch-prices.ts`); migration 0050 (`app.retail_quote`, `app.retail_quote_version`), and in it the one rule that says whether a price counts (`app.prices_shown`, `app.price_lines`, `app.prices_counted`), asked only through `services/api/src/authz/prices.ts`. Two rules the API kept move beside it: a published storefront (`app.branch_published`) and what lapsed reservations hold (`app.lapsed_units`). The dashboard's `prices_to_confirm` and Studio's `DailyPackUse.prices` count. Recorded the merge of PR #334.

**Why:** spec §6 and cat §9.2: every price a buyer will compare is one a shop confirmed itself, for one exact pack, less than 24 hours ago. The rule is written once, for a whole set of shops and packs, because the comparison (slice 4b) asks it for a city.

**Verified:** `tests/src/pro/branch-prices.test.ts`, `tests/src/authz/prices.test.ts`, `tests/src/db/prices.test.ts`, the storefront's, stock's and reservations' suites, and the whole privacy matrix; on the new `main`, the whole database suite (1,499 tests), the three parts of the privacy matrix, the scanner and the harness, all green. Four fresh reviews (the slice, privacy, stock and locks, then the whole again); each finding fixed. Terms of the rule were broken one at a time, and a test failed each time.

**Not verified:** Nobody has confirmed a price on `dev`: Le Prix du Jour's switch is off there until the founder opens it in Studio, with the app lane's M08.

**Decisions and questions:** No new question. FQ35's default stands: the owner, a manager and a sales clerk confirm prices.

**Next:** `ci`, the PR, the founder's card, the squash; then `api/st3-compare` (slice 4b), whose merge waits for the web lane's `web/st3-public-prices` on `dev`.
