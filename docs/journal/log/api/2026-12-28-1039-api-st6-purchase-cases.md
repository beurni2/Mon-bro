#### 2026-12-28 10:39 UTC · api · api/st6-purchase-cases · PR none

**Did:** Stage 6's slice 9b (`docs/plans/stage-6-purchase-cases.md`): `services/api/src/purchase-cases.ts` opens a case by itself for a purchase whose last day has passed, and one with what the shop said when it can't supply a piece. The first ends once it's handed over or its money goes back, or by an administrator who gives it back (`studio-decisions.ts`); the second is closed. The contract gains the two kinds, the shop's side `not_collected` and `StudioNotSupplied`. Migration 0098. Recorded: PR #513's merge.

**Why:** nobody at Mon Bro followed a deposit whose buyer never came, nor read why a shop couldn't supply (spec §13, §17; FQ135, FQ140).

**Verified:** in the session, on this tree: `tests/src/pro/purchase-cases.test.ts`, the suites of the cases, the decisions and the plans; the whole privacy step; the server's unit tests, the contract's tests, the app's and Studio's tests on the contract's examples, lint and types. The web lane played its pages against this server on one machine: nothing wrong found. A fresh reader, every finding corrected. Two of thirty-two planted faults aren't caught: an older rule of the database refuses them too.

**Not verified:** on `dev`: « Participations payantes » stays off there, until the founder's own yes.

**Decisions and questions:** none new. FQ128, FQ135 and FQ140 apply.

**Next:** `ci`, the pull request, its merge on the founder's approval and the coordinator's go; then the first plans on `dev`.
