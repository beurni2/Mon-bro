#### 2026-12-26 19:39 UTC · web · web/st4-case-corrections-read · PR none

**Did:** Read `rest_lost` on a case's decision (`src/cases.ts` `pickResolution`, `sharedLoss`): the shop bore a part of a payment taken back, and Mon Bro the rest. The corrections still say it until the API does.

**Why:** The api lane's next slice (`api/st4-late-evidence`, migration 0074, not on `main`) sends it to every role that reads the decision, support included, which gets no correction. It asked that Studio read it, and the payment as what comes first, before its pull request: today's Studio refuses a kind of wait it doesn't know, and would show such a case as unavailable. The second was in this branch already (`src/corrections.ts` `pickWait`).

**Verified:** `src/case-money.test.ts`: with it, without it, and with a value that isn't one, which leaves the case unread. 1,578 unit tests; `tsc`, ESLint, Prettier. The api lane's patch was read for both names and their meaning.

**Not verified:** Against the server with 0074, which is read once it's pushed; the samples can't hold these values before the contract does. `ci` (51997706951) and `web` (51997707012) of the first commit were stopped by this one. PR #432 is on `main` (`d02dfab1f`): its `ci`, `migrate` and `deploy-api` passed at 19:37 UTC, by the api lane.

**Decisions and questions:** None. The known limit of the first entry ends with 0074.

**Next:** `ci` and `web` green, the PR, the founder's decision card and the coordinator's go; then 0074 and money-health, read against the real server.
