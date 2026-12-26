#### 2026-12-26 19:46 UTC · api · api/st4-late-evidence · PR none

**Did:** Stage 4's slice 9e (`docs/plans/stage-4-corrections.md` section 6), migration 0074. What a shop gave back counts once a statement of the partner's has it, though a message heard before had said it was refused, for more than it owed, or another shop's (`app.repayment_denied`). A dispute's decision that has to know whether the shop was paid waits while a difference about that payout is open (`unsurePayout`), and is applied at once when two people settle it, or within the hour when a later statement does. On the case of a payment taken back, `options_wait_for` names that payment while its own last word is awaited, and a resolution says when the shop bore a part alone (`rest_lost`), which support reads too: both are the web lane's asks. Records PR #432's merge.

**Why:** F13 and T34: the partner's books are its last word, and nobody decides about money while they say otherwise.

**Verified:** in the session, on `main` at `d02dfab`:
- Every suite of the database, the cases and the money: 1,370 tests, the slice's own among them (`money/statements`, `support/waiting-decisions`, `support/case-corrections`).
- Eleven planted faults, each caught by a test: a decision taken, or offered, while something comes first; the payment's own word not named, or not before a statement has it; the rest of a loss always said, and never; a payout's difference forgotten, and one that's settled still counting; a statement's line that settles a money taken back, that settles what's said after it, and that settles nothing.
- The privacy matrix and the leak scanner, every part passes. The catalogue's failed once by chance: a made-up sum, what the partner held at a day's end, had come out with a few digits, and a request's random id held them. `tests/src/privacy/world.ts` draws it with eight digits now, as the others, and that part passes.
- `money/statement-random`: eighteen more made-up weeks (81 to 98), every payout, statement, difference and correction agreeing with the journal.
- Unit tests: `services/api`, `packages/domain`, `tools/ops`, and the contract's 2,353. Studio's own 1,575, unchanged, still pass with the contract's new values, and so do the 41 page tests of its statements, corrections, cases and measures.
- Two fresh readings: section 4 of `docs/journal/api.md` says what they found.

**Not verified:** on `dev`: each needs a made-up payment, which needs the founder's yes. The partner's words come from the simulated partner.

**Decisions and questions:** What the partner may say after its own record had confirmed or refused isn't guessed: only its contract says whether that can happen (FQ21 asks it; T44). Until then it's a difference or reads « À vérifier », and nothing leaves twice. Studio refuses today a case whose `options_wait_for` it doesn't know, so the web lane's PR that reads `payment` goes first.

**Next:** `ci`, the PR and its merge on the founder's card, after the web lane's PR that reads the new values; then `api/st4-money-health`.
