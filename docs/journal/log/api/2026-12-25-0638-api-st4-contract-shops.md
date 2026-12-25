#### 2026-12-25 06:38 UTC · api · api/st4-contract-shops · PR none

**Did:** Stage 4's slice 2b, the money's contract, part 2 (`docs/plans/stage-4-contract.md` section 2): twenty operations, all in the API's `PLANNED`. A shop's confirmed money, the sales held, its payouts, its payout account (`packages/contracts/src/schemas/shop-money.ts`), its cases (`shop-cases.ts`); in Studio, a dispute with both sides, a question to the shop, proofs, a decision previewed then applied, and the shop's appeal (`support.ts`). Their examples (`fixtures/shop-money.ts`, `fixtures/studio-cases.ts`). `services/api/src/uploads.ts` refuses the new purpose `case_evidence` until it's served. Records PR #373's merge.

**Why:** the app lane builds « Finances » (M18) and « Dossiers » (M19), and the web lane S07, on the mock. What was part 2 is cut in two: Studio's payouts and statements are part 3, `api/st4-contract-settlements`.

**Verified:** in the session: 2,175 contract tests, the API's 11 route tests, the app's shapes, types and lint; Studio's 1,305 unit tests, its new « Paiements » page included; on Postgres, 65 support tests, 17 upload tests and the leak scanner's 25. Four rounds of fresh reviews (24, 10, 10 and 7 points), each fixed or answered; the last found no leak and no wrong sum. On `main` after PR #373: `ci` 51738348476 and `deploy-dev` 51738348370 green.

**Not verified:** nothing serves these operations; the mock's answers were read as examples, not on a page.

**Decisions and questions:** no new ADR or question: FQ128 and FQ129 stand on their defaults, ADR-077 holds a decision while a payout is on its way. Nobody types the name of a payout account's holder: the server gives the partner the name Mon Bro verified, so slice 8a needs Studio to record the owner's verified name with a dossier's approval (S03, with the web lane). A case about a payment opened by Studio itself, which FQ128 allows, isn't in this part.

**Next:** `ci`, the PR and its approval; then `api/st4-posting-rules`, and part 3 beside it.
