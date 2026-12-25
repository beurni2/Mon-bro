#### 2026-12-25 00:26 UTC · web · web/st3-price-checks · PR none

**Did:** The checks of the day's prices in Studio (S05; `docs/plans/stage-3-web-price-checks.md`). « Activité du marché » joins Assistance (`apps/studio/src/areas.ts` `MARKET_PAGES`) with « Contrôle des prix »: the prices to check today, or the checks done under the 30 days' figure (`app/(studio)/assistance/marche/prix-du-jour/page.tsx`), and one price with where to go and its result, chosen then confirmed (`[id]/page.tsx`, `flow.tsx`, `steps.ts`, `actions.ts`, `review.ts`). `src/price-checks.ts` picks the shown fields and says where a price stands. The opening hours are the shop page's component, moved to `app/(studio)/hours.tsx`. Ten S05 rows in the inventory.

**Why:** Slice 4 of `docs/plans/stage-3-web.md`; the api lane's PR #355 (`72cffb91a`) answers on `dev` since 2026-12-25.

**Verified:** `tsc`, `eslint`, the unit tests (1,273), the copy lint, `format:check`; Studio's whole browser suite, 748 passed (265, 245 and 238, three runs side by side) before the review's fixes, then the specs they touch again (price checks 9, navigation 13, forms and resend 165). Review: two fresh ones, one against the merged API and one of its fixes: one must-fix (an administrator whose roles couldn't be read was told only an administrator may record), two should-fix and four small ones, all fixed or answered in the PR. PR #353 is on `main` (`cbe0202cc`). Its `ci` (51681888286), `web` (51681888318) and `deploy-dev` (51681888350) are green on `main`, live on `dev` at 23:21 UTC on 2026-12-24.

**Not verified:** The pages signed in on `dev`: this session can't sign in. No result recorded there: it can't be undone, so it waits for the founder's own yes.

**Decisions and questions:** The page is « Contrôle des prix », not the feature's name « Prix du Jour », in the plain words of ADR-073. Asked of the api lane, with no hurry: `current` in the list's items.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go.
