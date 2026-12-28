#### 2026-12-27 22:35 UTC · app · app/st6-follow-ups · PR none

**Did:** Two words the server will say later, read before the contract has them (`docs/plans/stage-6-app-follow-ups.md`): a refund's reason `plan_cancelled`, « Mon Bro a annulé ce Plan d’offre. », and a shop's case kind `not_collected`, « Un produit n’a pas été retiré à temps »: `src/api/shapes.ts`, `src/api/payments.ts`, `src/api/shopCases.ts`, `strings/buyer.json`, `strings/pro.json`. A shop's own cancellation now says « La boutique a annulé ce Plan d’offre. ».

**Why:** The api lane asked for both: its next slices add each word to a closed list, and the app has to know it first. Under « Remboursement à venir », « Annulé par la boutique » read as if the refund were cancelled. spec §13, §17; T9, T20, T34, T41, T47; FQ135.

**Verified:** Types, ESLint, Prettier and the copy lint clean; the app's whole suite, 5,334 tests. A second fresh review, of this change alone: every finding corrected or answered (the plan's Review).

**Not verified:** With a server that sends either word: none does yet. No picture shows them.

**Decisions and questions:** None. `plan_cancelled` leaves the app's own type once the contract has it.

**Next:** `ci`, the PR, its pictures, the approval and the coordinator's slot.
