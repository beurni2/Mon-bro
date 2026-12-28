#### 2026-12-28 11:03 UTC · web · web/st6-plans-read · PR none

**Did:** S06 reads what `api/st6-studio` added to a Plan d'offre.
- `apps/studio/src/plans.ts`: `cancelled_at` on a plan's line; `unsettled` and `your_part` on its page.
- The page counts the places not dealt with yet, and warns ten minutes after the result or the cancellation (`settlesLate`).
- Someone who works in the shop, or has a place in the plan, sees no act but why (`another-person.tsx`; FQ150); a refusal for that reason leads back to the plan.
- Two new rows in `design/reference/INVENTORY.md`.
- Records PR #511, merged on 2026-12-28 at 10:58 UTC (`4c4bdce07`) at `14ca4be28`, under the founder's message of 09:04 UTC.

**Why:** The server gives these three since `api/st6-studio`; until Studio read them, a plan whose buyers waited for their money or their purchase looked finished.

**Verified:** 1695 unit tests; `tsc`, ESLint, Prettier, the copy lint; in a browser, `e2e/plans.spec.ts`, `e2e/plan-acts.spec.ts` and the fixtures' check against the contract. Against the real server on this machine, with made-up shops, buyers and payments: a plan cancelled with the worker stopped, then eleven minutes later, then with the worker back; an administrator with a place in a plan, and one who works in its shop. A fresh review: eight points, each fixed.

**Not verified:** `ci` on this commit. On `dev`, signed in: no plan is published there yet.

**Decisions and questions:** None new; FQ150's answer covers plans since the api lane extended its text.

**Next:** `ci` green, the PR, its approval.
