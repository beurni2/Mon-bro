#### 2026-12-25 23:02 UTC · web · web/st4-owner-name · PR none

**Did:** Made two sentences exact, after a second, short review of the last changes. When a name is corrected, « Un compte donné sous le nom remplacé est refusé : les versements attendent qu'elle en donne un à nouveau. », since the same number given again will do. On « Argent bloqué ou en attente », the line under a shop with no account to be paid on says who does what, « Son propriétaire le donne dans Espace Pro, puis le partenaire le vérifie. » (`payouts.held.account`): the old one repeated the line above, and asked the partner to check an account it had refused. Two comments say that the name is checked, and read again, as the decisions are.

**Why:** The server ends an account given in the owner's former name and takes the same number again (`services/api/src/money/payout-accounts.ts`, `account-check.ts`); a sentence in Studio must be true in each case it shows for.

**Verified:** The browser tests of Boutiques, of the payouts and of a shop's forms; the copy lint and the typecheck.

**Not verified:** On `dev`. `ci` on this commit.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's approval by decision card, the coordinator's go.
