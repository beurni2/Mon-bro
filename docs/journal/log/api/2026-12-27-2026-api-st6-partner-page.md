#### 2026-12-27 20:26 UTC · api · api/st6-partner-page · PR none

**Did:** Stage 6's slice 6b, the page where a buyer confirms with their operator (`docs/plans/stage-6-partner-page.md`). Once « Payer » is pressed, the payment's own read gives the partner's address, `pay_url`, to its buyer alone, and only while their place is held (`services/api/src/money/payment-reads.ts`). The partner is told until when the place may be paid and on which network; an instruction that would arrive too late doesn't leave (`payment-jobs.ts`). On `dev` the page is the simulated partner's (`simulated-page.ts`): it says it's a simulation first, and takes « Payer », « Refuser » or « Fermer sans répondre ». Migration 0085. A saving's `refunded_xof` and `corrected_at` are worded more exactly in the contract. Recorded: PR #480's merge.

**Why:** B18 is built on the mock and waits for this address (spec §11, §15; T34, T35).

**Verified:** in the session, on this tree: `tests/src/pro/campaign-page.test.ts` over the routes, who reads the address and until when; `tests/src/money/simulated-page.test.ts`, one answer counted among many, at the last instant too, and the page over HTTP; the older payment tests; the matrix's rows of a payment, with two addresses planted; the server's 988 unit tests; the contract's tests, lint and types. A fresh reader, every finding corrected.

**Not verified:** on `dev`: its table is made by `ops money` with no act once this is deployed, and « Paid joins » stays off there until 7d. Whether the contracted partner can end a payment at a set time is a question for its contract (FQ21).

**Decisions and questions:** none new. FQ25 (five minutes) by its default.

**Next:** `ci`, the pull request, its merge on the founder's card and the coordinator's go; then what the partner's word makes of the place (`api/st6-admit`).
