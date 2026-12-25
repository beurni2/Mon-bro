#### 2026-12-25 11:59 UTC · web · web/st4-statements · PR none

**Did:** S12's first part in Studio's Finances. « Relevés du partenaire » (`apps/studio/app/(studio)/finances/releves/`, `src/statements.ts`): a line a day, the missing days named, each day's sums on both sides and what earlier days left. « Différences » (`finances/differences/`, `src/differences.ts`): to settle, then settled; one difference with its two sides, the money it holds, its history, its corrections to read, and three things to do: « Vérifier le statut », « Suivi » (`src/follow.ts`, `finances/follow.tsx`, `finances/follow-step.ts`, now shared with S10) and « Joindre une preuve » (S07's form, `assistance/dossiers/[id]/preuve/`, for a difference too). À traiter gains « Différences à régler »; a payment, a refund, a payout and an amount held lead to their difference.

**Why:** Slice 6 of `docs/plans/stage-4-web.md` (S12; F13; T34, T40). Its plan: `docs/plans/stage-4-web-statements.md`.

**Verified:** `tsc`, `eslint`, the unit tests, the copy lint, `format:check`; Studio's whole browser suite, 903, in three parts: two failed, S11's tests of the money held, whose reason now leads to its difference; corrected, and run again with S12's own after the second review. Two fresh reviews: no leak, no double send, no wrong state after a lost answer; what earlier days left apart was hidden on a day that agrees, a payout refused but perhaps paid was said not received, and money that came in unasked was said not to have moved; all corrected.

**Not verified:** On `dev`: « Relevés indisponibles » until the api lane's `api/st4-reconciliation`. PR #388 is on `main` (`971e6da70`): its `ci` (51780849951) and `deploy-dev` (51780849969) on `main` were still going.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the coordinator's go; then `web/st4-corrections`.
