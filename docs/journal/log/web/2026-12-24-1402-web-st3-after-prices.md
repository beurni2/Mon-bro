#### 2026-12-24 14:02 UTC · web · web/st3-after-prices · PR none

**Did:** Five small corrections, noted while building the redesign and Stage 3's first web slices (`docs/plans/stage-3-web-after-prices.md`). In Studio: a command pressed twice before the page's scripts run is one command (nine forms hold a key, and changed words take a steady one); Assistance's four pages offer a decision while the roles are unknown, as every other page does; a reason is said « non enregistré » only when no earlier send is in doubt; a new category refused before the scripts run says why and keeps its name. On the public page: an answer without the prices is « Prix indisponibles ». `docs/LIMITATIONS.md` gains the row on tabs Playwright doesn't announce. Records PR #339's merge (2026-12-24, 13:16 UTC, `ce58c6484`, at `5fbd5e932`).

**Why:** T54, T6, T47 and T4. The API always sends a shop's prices since #340, an empty list included.

**Verified:** `tsc`, `eslint`, the unit tests (Studio 1,233, the site 66), the copy lint, `format:check`; Studio's browser suite, whole, 731 of 731, before the third review's fix (how the key for changed words is made), then eight specs that send commands, 171 of 171, with it; the site's, 21 of 21; the new tests of the keys and of the roles fail on `main`'s code. On `dev`, a sample shop's answer holds an empty list and a count of 0, and its page reads « Aucun prix récent ». Three fresh reviews, of the whole, then of what each led to; every finding fixed or answered in the PR.

**Not verified:** A price on `dev`: none exists there until the founder follows a product.

**Decisions and questions:** Left as it is: a new product or a draft refused before the page's scripts run comes back without its words, since the step keeps only its key. No question.

**Next:** `ci` and `web` green, the PR, the coordinator's go; then `web/st3-price-guidance`.
