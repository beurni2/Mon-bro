#### 2026-12-25 21:49 UTC · api · api/st4-payout-account · PR none

**Did:** Stage 4's slice 8a (`docs/plans/stage-4-payout-account.md`), migration 0065: the account a shop is paid on (M18). Its owner gives it with a code sent by SMS to their own number (`services/api/src/payout-account.ts`; `services/api/src/auth/code-limits.ts`, shared with sign-in and counted apart). The worker asks the partner whose it is, under the name Mon Bro verified (`services/api/src/money/account-check.ts`). The shop's name is kept when Studio approves it; an administrator writes the owner's down (`recordVerifiedOwnerName`, S03). A sale is payable once the account is verified and 72 hours have passed. Records PR #410, merged as `bbe82d9`; on `main`: `ci` 51848238847 and `deploy-dev` 51848238842 passed.

**Why:** spec §16, §18, §32; M18, S03; T9, T13, T20, T21, T24, T44; FQ129: a stolen phone mustn't be enough to take a shop's money.

**Verified:** in the session, on `main` at `bbe82d9`:
- `tests/src/money/payout-account.test.ts` (24), `tests/src/pro/verified-names.test.ts` (12), `tests/src/db/payout-account.test.ts` (12), and the money, cases, shops, sign-in and database suites: 764 tests passed. Unit tests: `services/api` 784, `packages/contracts` 2,349, Studio 1,551.
- 47 faults planted one at a time: 46 are caught, 3 of them by tests completed since; the last (another owner's code for the same shop) can't happen today, since a shop has one owner ever. One more showed a check that did nothing, now gone.
- `tests/src/money/script.test.ts` starts the API and the worker as on `dev`: the worker opens a number the API sealed.
- Migration 0065 ran on an empty database and on one filled under 0064.
- The privacy matrix's rows for the new routes and for Studio's page of a shop, and the leak scanner. `ci` plays the matrix whole.

**Not verified:** any of it on `dev`, where the first account is to be given from the app by a sample shop's owner; a real partner's check (T44).

**Decisions and questions:** FQ129's default says one thing more: an account in a name corrected since is paid no more. T24's order and ADR-077 name the payout account.

**Next:** `ci`, the PR and its merge; then `api/st4-settlements` (migration 0066).
