#### 2026-12-25 13:05 UTC · web · web/st4-corrections · PR none

**Did:** S12's second part in Studio (`apps/studio/app/(studio)/finances/correct/`, `src/corrections.ts`, `src/correcting.ts`). « Corriger nos comptes » on a difference: each thing that may be proposed with what it would change, the proof first where the partner's written answer is needed, a reason. « Correction à approuver »: somebody else approves or refuses; its author may only take it back. « Rendre cet argent »: money no order holds, back to whoever paid it. « Décider qui paie » on the case of a payment the partner took back (S07): the shop or Mon Bro, with the words the shop reads. « Dossiers » says which case has a correction to approve; a payment's shop share says « Rien » once the partner took its money back.

**Why:** Slice 6 of `docs/plans/stage-4-web.md` (S12, S07; F13; FQ127; T34, T40, T43). Its plan: `docs/plans/stage-4-web-corrections.md`.

**Verified:** `tsc`, `eslint`, the unit tests (1,535), the copy lint, `format:check`; Studio's whole browser suite, 929, in three parts: one failed, a photograph's test whose page took longer than 5 seconds to come while other checks ran on the same computer; run alone six times on this tree, it passed each time. Two fresh reviews: no leak, nothing sent twice, no way to approve one's own correction; words typed for one correction could stand under another, a correction taken back read as refused, « Dossiers » didn't say which case waits, and two sentences said more than is known (that the shop would be paid; that everything goes back to the buyer); all corrected.

**Not verified:** On `dev`: « Différences indisponibles » until the api lane's `api/st4-reconciliation`. PR #390 is on `main` (`8e1ef00a0`): its `ci` (51787995279) and its `deploy-dev`'s migrate, deploy-api, deploy-studio and deploy-site (51787995321) are green on `main`, the probe still going.

**Decisions and questions:** None. Left as it is: a kind of correction the service refuses by name says « Choisissez comment régler… », which nobody can reach from the page.

**Next:** `ci` and `web` green, the PR, the coordinator's go; then `web/st4-measures`.
