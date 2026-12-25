#### 2026-12-25 10:10 UTC · web · web/st4-decisions · PR none

**Did:** « Décider » for a case about money (S07, `apps/studio/app/(studio)/assistance/dossiers/[id]/decider/`): both sides read again, then « Remis comme convenu » or « Pas fourni comme convenu », each with the effects the server previews (`src/case-decision.ts`), what the buyer reads, what the shop reads and the internal reason, a last look and one button (`steps.ts`, `flow.tsx`). A buyer who contests is answered there, by keeping the first decision or giving the money back; a shop's appeal is read and answered on the case's page (`[id]/case-actions.tsx`). The case's own decision and a shop's own case's « Simulation » label now come from the contract's part 3 (`src/cases.ts` `simulatedCase`); `decidedHere` is gone. Its 15 states in the inventory.

**Why:** Slice 4 of `docs/plans/stage-4-web.md`, second of three (F14's first half; FQ128, ADR-077): the money of such a case moves only by a decision made on the server's own sums (T38, T43), once (T54).

**Verified:** `tsc`, `eslint`, the unit tests, the copy lint, `format:check`; Studio's whole browser suite in three parts, 832 passed, then the tests of the pages the last corrections touch again, 37 passed. Three fresh reviews: one of the draft, one of the whole branch (nothing on money or access; 5 on the words shown after a doubt or a refusal) and a short one of those corrections (4 more of the same kind); all corrected, but two notes: « Répondre à la boutique » loses the words typed when the case no longer takes them, and a contested case doesn't show what the shop read of the first decision. PR #382 is on `main` (`dc1bbf68c`): `ci` (51765594065) and `deploy-dev` (51765594159) green on `main`.

**Not verified:** On `dev`: the api lane serves these decisions with `api/st4-disputes`.

**Decisions and questions:** None of the founder's. The api lane confirmed that an appeal answered by keeping the decision doesn't start the shop's 48 hours again: they run from the first decision, or from the pickup if it's later (FQ125); the page says which.

**Next:** `ci` and `web` green, the PR, the coordinator's go; then `web/st4-proofs`.
