#### 2026-12-26 10:22 UTC · api · api/st4-reconciliation · PR none

**Did:** Stage 4's slice 9a (`docs/plans/stage-4-reconciliation.md`), migration 0070. The worker asks the partner for each day's statement (`fetchStatements`, `services/api/src/money/statements.ts`), keeps it whole and once, hears what no message had told by the same functions as a message (`hearLines`), then compares both sides under the locks each movement's own words take (`gapsOf` and `bring`, `money/differences.ts`; `money/difference-subjects.ts`). What doesn't agree is an `app.difference`: it holds its sale (`salesMoney`) and the refunds of a payment the partner may not hold (`mayLeave`), and the partner's own word settles it. `app.account_day` closes each day of `partner_clearing` once. Studio's seven operations are in `services/api/src/studio-differences.ts`. Also records PR #423's merge.

**Why:** F13, spec §15 and §16: until now a lost message or a movement the partner had alone was never seen. Slice 9 is split in four so that each can be reviewed: 0071 gives back money nobody asked for, 0072 corrects with two people, 0073 takes the partner's word that comes late.

**Verified:** in the session, on `main` at `22bb8ec`:
- The slice's own suites: `money/statements` 42 tests, `money/statement-reads` 18, `db/statements` 13, and `money/statement-random` over 90 made-up months, in which messages are lost and lines are left out or changed.
- With them, 1,184 tests of the database, the cases and the money, all run on the final code, and the made-up payouts and debts.
- Unit tests: `services/api` 784, `packages/contracts` 2,349, `packages/domain` 289, `tools/ops` 312, Studio 1,568; Studio's 799 own examples against the contract.
- The whole privacy matrix and the leak scanner, with differences about a payment, a debit nobody asked for, a fee, a refund and a payout, their notes and proofs planted; fifteen of the money's operations again on the final code.
- Eight faults planted one at a time in the last corrections, all caught.
- Three fresh readings: section 4 of `docs/journal/api.md` says what they found.

**Not verified:** on `dev`, where the worker asks for its first statements once this is live. A real difference there needs a made-up payment, which needs the founder's yes.

**Decisions and questions:** A statement is only answered by a statement: the partner's record agreeing with ours doesn't settle what its own account lacks. Lines of several sums under one reference are never heard as one payment. Until 0071 and 0072, a difference only a person can end stays open and holds its sale.

**Next:** `ci`, the PR and its merge; then `api/st4-give-back` (0071).
