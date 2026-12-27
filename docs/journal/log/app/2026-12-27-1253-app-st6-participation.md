#### 2026-12-27 12:53 UTC · app · app/st6-participation · PR none

**Did:** A buyer follows the Plans d'offre they take part in, and leaves one (B04's Plan en cours, B15, B20; `src/plans/useLeave.ts`, `src/plans/moved.ts`, `src/plans/PlansFlow.tsx`, `src/plans/planWords.ts`, `src/screens/MyPlans.tsx`, `src/screens/Plan.tsx`, `src/api/plans.ts`; `docs/plans/stage-6-app-participation.md`). Their running plans are on Accueil, two at most, and first in « Bons plans », whatever their zones. « Annuler ma participation » asks first, with what comes back, until the instant the plan's terms give; then the page says « Ta participation est annulée. » and the refund as its payment has it. The Lab's states and their inventory rows. PR #465's merge and `main`'s runs after it recorded.

**Why:** Stage 6, slice 5 (`docs/plans/stage-6-app.md`, approved on 2026-12-26); spec §11, §13; ux §04, §10, §11; T1, T9, T14, T34, T35, T41, T43, T52, T54, T66; F01, F06, UX06.

**Verified:** Types, ESLint, Prettier and the copy lint clean; 430 of the tests around it pass (these pages, joining, paying, the guards, what the phone keeps, their Lab states). The contract's own examples pass the app's guards. A fresh review of the whole named twelve points: all answered, each correction with a test (the plan's Review). The mistakes planted in the code were each noticed.

**Not verified:** On `dev`, or on a phone: no plan can be joined there yet, so only the contract's examples and the tests' own server. The pictures are to come.

**Decisions and questions:** None new. One difference from F01: each line says its shop, since two shops may each have a plan for the same product.

**Next:** `ci`, the PR, its pictures read beside F01, F06 and F07, the coordinator's slot. Then `app/st6-outcome`.
