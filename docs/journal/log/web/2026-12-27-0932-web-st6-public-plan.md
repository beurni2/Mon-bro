#### 2026-12-27 09:32 UTC · web · web/st6-public-plan · PR none

**Did:** W01, the public page of a Plan d'offre, at `/plan-offre/<public_id>`, and the running plans on a shop's public page (W03).
- `apps/site/src/plan.ts`: `getCampaign`'s answer picked field by field; an answer that contradicts itself (a count that doesn't lead to its price, a date out of its order, a maximum that isn't the ladder's) shows « Service indisponible », never a doubtful price.
- `app/plan-offre/[public_id]/`: every state, from before the opening to the decision; « Partager » opens the phone's own sheet. What's shared with W03 is in `src/answer.ts`, `src/product.ts`, `app/paid-now.tsx`, `app/said.tsx`.
- `proxy.ts`: a public page answers 503 while the service is down (`docs/LIMITATIONS.md`).
- The inventory's W01 rows, and FQ144's sentences no source gives.
- Records PR #458: merged on 2026-12-27 at `a4a912970` on the founder's decision card (08:27 UTC); main's `ci` (52085288094, second try) and every job of its `deploy-dev` (52085288142, second try) are green. And PR #457: main's `ci` (52076381118) and every job of its `deploy-dev` (52076381113) are green.

**Why:** Slices 2 and 4 of `docs/plans/stage-6-web.md`, together, since the buyer's contract (PR #459) gives both.

**Verified:** 79 unit tests; 34 browser tests on a double of the API that answers the contract's own examples, at four sizes, with axe; `tsc`, ESLint, Prettier, the copy lint. Two fresh reviews: no leak, and nothing wrong in the request the site makes to itself. The first's nine points are corrected, the main ones being the moment after which nobody can cancel, the count checked against the ladder, and a page for a service that's down answered 503. Since then the page says which fees don't come back; the second review, on the contract as merged, read 200,000 legitimate answers without one refused, and its points are corrected: a plan that ends without a confirmed place says so, not that nobody paid (T35); the total no longer says « maintenant » where nobody can pay; the refusals in `plan.test.ts` that passed for another reason now test what they name (each check taken out of `plan.ts` in turn makes the file fail).

**Not verified:** On `dev`, where no plan exists yet.

**Decisions and questions:** FQ144's default gains the sentences for the moment after which nobody can cancel, a plan that ends without a confirmed place, and the fees.

**Next:** `ci` green, the PR, the founder's decision card and the coordinator's go.
