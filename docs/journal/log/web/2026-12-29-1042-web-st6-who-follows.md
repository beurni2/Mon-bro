#### 2026-12-29 10:42 UTC · web · web/st6-who-follows · PR none

**Did:** Studio reads the contract's `daily_pack.followed_by` and `stopped_at` (ADR-090). A product's page says « Suivi par Studio depuis le … » or « Suivi depuis le …, avec le premier prix d’une boutique », « Suivi arrêté par Studio le … », and that a product nobody follows will be with a shop's first price, where its record lacks nothing (`record.tsx` `dailyWords`). The page to follow says what Studio's own follow adds, the page to stop that shops can't give a price until Studio follows it again, « Suivis » with none how one comes. `src/photo-steps.test.ts`: two photos approved at once are checked each with its own words, no longer in an order the code doesn't promise. Recorded PR #559's merge (`6f84d52d8`).

**Why:** The api lane's ADR-090: Studio no longer decides alone what Le Prix du Jour lists, and its pages said it did. The api lane saw that test fail once in a whole run.

**Verified:** `apps/studio`: 1,738 unit tests, `tsc`, eslint, prettier, the copy lint; `e2e/daily-pack.spec.ts` 13 of 13, looked at at 1280 and 390.

**Not verified:** the whole browser suite and `ci`; `dev`, which needs a sign-in.

**Decisions and questions:** The shop is never named: the contract gives no name (T9).

**Next:** a fresh read, the whole browser suite, `ci`, the PR.
