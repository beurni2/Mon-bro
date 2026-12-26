#### 2026-12-26 18:38 UTC · api · api/st4-case-corrections · PR none

**Did:** Stage 4's slice 9d (`docs/plans/stage-4-corrections.md` section 5), migration 0073. On the case of a payment the partner took back, one person proposes who bears what the sale no longer covers, and another approves or refuses it (`proposeStudioCaseCorrection`, `decideStudioCorrection`): its shop, out of its share while the partner holds it, else as a debt, and never for more than it had; or nobody. `services/api/src/case-corrections.ts` works out each option for the read and the command alike; the rules a difference and a case share moved to `money/correction-records.ts`. The case and its shop then say who bears it, in words written for the shop; what's left for another keeps the case open; the shop may contest its part, once. Also records PR #430's merge.

**Why:** spec §17: the rest of a reversal isn't written off by one person, nor charged to a shop in silence (FQ127, FQ128, T43).

**Verified:** in the session, on `main` at `81b223c`:
- The slice's own suites on the final code: `support/case-corrections` 26 tests, `db/case-corrections` 6; and every suite of the database, the cases and the money, 1,362 tests.
- `money/statement-random`: 80 made-up weeks in which two people settle, or refuse to settle, who bears whatever was taken back; 26 of them on the final code. In the end the two accounts differ by exactly what's still open, no shop bears more than it had, and each case ends as its correction says.
- Unit tests: `services/api`, `packages/domain`, `tools/ops`, Studio, and the contract's 2,352; Studio's own pages of statements, payouts and cases against the changed contract, 48 tests: one didn't find its page's text in time while the machine ran the other checks, and passed five times of five alone.
- The privacy matrix and the leak scanner, whole, with the proposal for every role on eight kinds of case and the approval, and three planted cases: one refused, one that waits, one settled. The last reading's two corrections came after; they add no field to any answer.
- 24 faults planted one at a time: 23 caught. The other takes away the first of two checks that keep support from reading a proposal, and the second then does it alone; taking the second away is caught.
- Three fresh readings: section 4 of `docs/journal/api.md` says what they found.

**Not verified:** on `dev`: a payment taken back there needs a made-up one, which needs the founder's yes. The partner's words come from the simulated partner.

**Decisions and questions:** A proposal made before the partner has to say more of the payment or of the shop's payout stands, and waits. What still needs the partner's late word is in the plan's section 5, « Known limits ».

**Next:** `ci`, the PR and its merge on the founder's card; then `api/st4-late-evidence` (0074).
