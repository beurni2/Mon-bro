#### 2026-12-27 05:45 UTC · api · api/st6-check-states · PR none

**Did:** Espace Pro's context (`getMyPro`, `GET /v1/me/pro`) says beside each address where its own check stands: `BranchAccess.check_state`, absent for an address judged with the shop's file (FQ146). The contract has an example of a refused address and the same one added again. PR #453's merge is recorded.

**Why:** the app lane's page of an address's check. An address that Studio refused and its owner added again has the same name and zone, so « Changer de boutique » showed two lines nobody could tell apart. Whoever works there already reads this word from the address itself (`Branch.check_state`), so nobody learns more than before.

**Verified:** `tests/src/pro/branch-checks.test.ts`: the word for each role there, without what Studio wrote; a refused address, the same one added again, and the first one without the word. The rows of `getMyPro` and `getBranch` of the privacy matrix, with the scanner's whitelist. The contract's tests, types and lint. A fresh reviewer found no leak and three small points, each corrected: the field's words, the order of the example, and a cashier of the shop's other address, who reads neither the address nor the word.

**Not verified:** the app's page, which reads the field once this is on `main`.

**Decisions and questions:** the field is optional in the contract, as every new answer field is until the app reads it.

**Next:** its pull request and the founder's card.
